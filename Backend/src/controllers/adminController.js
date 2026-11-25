import mongoose from 'mongoose';
import User from '../models/User.js';
import Device from '../models/Device.js';
import Pairing from '../models/Pairing.js';
import PairCode from '../models/PairCode.js';
import FallEvent from '../models/FallEvent.js';
import Alert from '../models/Alert.js';
import NearbyPresence from '../models/NearbyPresence.js';
import AuditLog from '../models/AuditLog.js';
import { messaging } from '../config/firebase.js';
import { deliverAlertToRecipients } from '../services/recipients.js';
import { emitAdminEvent } from '../services/realtime.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const ACTIVE_ALERT_STATUSES = ['detected', 'pending', 'sent', 'delivered'];
const ALLOWED_INCIDENT_UPDATE_STATUSES = ['acknowledged', 'resolved', 'dismissed', 'cancelled'];
const ALLOWED_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
const ALLOWED_TYPES = ['fall', 'received', 'sent', 'system', 'emergency'];

function parsePagination(query, defaultLimit = 20, maxLimit = 100) {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || defaultLimit, 1), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseCoordsFromLocation(location) {
  if (typeof location !== 'string') return null;
  const match = location.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return null;
  }
  return { lat, lng };
}

async function recordAudit(req, action, targetType, targetId = null, details = {}) {
  try {
    const entry = await AuditLog.create({
      actor: req.userId,
      actorEmail: req.adminUser?.email || undefined,
      action,
      targetType,
      ...(targetId ? { targetId: String(targetId) } : {}),
      details,
      ip: req.ip,
    });
    emitAdminEvent('admin:audit', {
      id: String(entry._id),
      action,
      targetType,
      targetId: targetId ? String(targetId) : null,
      actorEmail: entry.actorEmail,
    });
  } catch (err) {
    console.error('AuditLog write error:', err.message);
  }
}

function serializeIncident(alert) {
  const fall = alert.fallEventId && typeof alert.fallEventId === 'object' ? alert.fallEventId : null;
  const owner = alert.owner && typeof alert.owner === 'object' ? alert.owner : null;
  const sourceDevice =
    alert.sourceDevice && typeof alert.sourceDevice === 'object' ? alert.sourceDevice : null;

  return {
    id: String(alert._id),
    eventId: alert.eventId || null,
    title: alert.title || 'Fall Detected',
    message: alert.message || '',
    severity: alert.severity || 'High',
    type: alert.type || 'fall',
    status: alert.status || 'sent',
    timestamp: (alert.timestamp || alert.detectedAt || alert.createdAt).toISOString(),
    deviceName: alert.device || sourceDevice?.name || 'Unknown Device',
    location: alert.location || null,
    coords: parseCoordsFromLocation(alert.location),
    impactG: alert.impactG ?? fall?.impactForce ?? fall?.sensorData?.peakImpactG ?? null,
    isHighlighted: Boolean(alert.isHighlighted),
    contactsNotified: alert.contactsNotified || [],
    owner: owner
      ? {
          id: String(owner._id),
          name: owner.name,
          email: owner.email,
          phone: owner.phone || null,
        }
      : { id: String(alert.owner) },
    sourceDevice: sourceDevice
      ? {
          id: String(sourceDevice._id),
          name: sourceDevice.name,
          type: sourceDevice.type,
          deviceId: sourceDevice.deviceId,
          isOnline: Boolean(sourceDevice.isOnline),
          batteryLevel: sourceDevice.batteryLevel,
        }
      : null,
    fallEvent: fall
      ? {
          id: String(fall._id),
          status: fall.status,
          confidence: fall.confidence,
          impactForce: fall.impactForce,
          notes: fall.notes || null,
          sensorData: fall.sensorData || null,
        }
      : null,
    delivery: (alert.delivery || []).map((d) => ({
      device: d.device && typeof d.device === 'object'
        ? { id: String(d.device._id), name: d.device.name, type: d.device.type }
        : { id: String(d.device) },
      status: d.status,
      at: d.at,
    })),
  };
}

export const getOverview = asyncHandler(async (req, res) => {
  const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const [
    activeAlerts,
    totalFalls,
    totalAlerts,
    onlineDevices,
    totalDevices,
    activeMeshNodes,
    totalUsers,
    activeUsers,
    deliveryStats,
    trendRaw,
    severityRaw,
    recentRaw,
  ] = await Promise.all([
    Alert.countDocuments({ status: { $in: ACTIVE_ALERT_STATUSES } }),
    FallEvent.countDocuments(),
    Alert.countDocuments(),
    Device.countDocuments({ isOnline: true }),
    Device.countDocuments(),
    NearbyPresence.countDocuments({ isActive: true }),
    User.countDocuments(),
    User.countDocuments({ isActive: { $ne: false } }),
    Alert.aggregate([
      { $unwind: '$delivery' },
      { $group: { _id: '$delivery.status', count: { $sum: 1 } } },
    ]),
    Alert.aggregate([
      { $match: { timestamp: { $gte: sevenDaysAgo } } },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } },
            type: '$type',
            status: '$status',
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Alert.aggregate([{ $group: { _id: '$severity', count: { $sum: 1 } } }]),
    Alert.find()
      .sort({ timestamp: -1, createdAt: -1 })
      .limit(8)
      .populate('owner', 'name email phone')
      .populate('sourceDevice', 'name type deviceId isOnline batteryLevel')
      .populate('fallEventId', 'status confidence impactForce notes sensorData'),
  ]);

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  for (const row of deliveryStats) {
    if (row._id === 'sent') sentCount = row.count;
    else if (row._id === 'failed') failedCount = row.count;
    else if (row._id === 'skipped') skippedCount = row.count;
  }
  const attempted = sentCount + failedCount;
  const fcmDeliveryRate = attempted > 0 ? Number(((sentCount / attempted) * 100).toFixed(1)) : null;

  // Build continuous 7-day trend series
  const trendMap = new Map();
  for (let i = 0; i < 7; i++) {
    const d = new Date(sevenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    trendMap.set(key, { date: key, falls: 0, emergencies: 0, cancelled: 0 });
  }
  for (const row of trendRaw) {
    const bucket = trendMap.get(row._id.day);
    if (!bucket) continue;
    if (row._id.status === 'cancelled' || row._id.status === 'dismissed') {
      bucket.cancelled += row.count;
    } else if (row._id.type === 'emergency') {
      bucket.emergencies += row.count;
    } else {
      bucket.falls += row.count;
    }
  }

  const severityBreakdown = { Low: 0, Medium: 0, High: 0, Critical: 0 };
  for (const row of severityRaw) {
    if (row._id && row._id in severityBreakdown) {
      severityBreakdown[row._id] = row.count;
    }
  }

  res.json({
    success: true,
    data: {
      kpis: {
        activeAlerts,
        totalFalls,
        totalAlerts,
        onlineDevices,
        totalDevices,
        activeMeshNodes,
        totalUsers,
        activeUsers,
        fcmDeliveryRate,
        fcmCounts: { sent: sentCount, failed: failedCount, skipped: skippedCount },
        firebaseConfigured: Boolean(messaging),
      },
      trends: Array.from(trendMap.values()),
      severityBreakdown,
      recentIncidents: recentRaw.map(serializeIncident),
    },
  });
});

export const listIncidents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 20, 100);
  const filter = {};

  if (req.query.status) {
    filter.status = String(req.query.status);
  }
  if (req.query.severity && ALLOWED_SEVERITIES.includes(req.query.severity)) {
    filter.severity = req.query.severity;
  }
  if (req.query.type && ALLOWED_TYPES.includes(req.query.type)) {
    filter.type = req.query.type;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ title: rx }, { message: rx }, { device: rx }, { location: rx }];
  }

  const [items, total] = await Promise.all([
    Alert.find(filter)
      .sort({ timestamp: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('owner', 'name email phone')
      .populate('sourceDevice', 'name type deviceId isOnline batteryLevel')
      .populate('fallEventId', 'status confidence impactForce notes sensorData'),
    Alert.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: items.map(serializeIncident),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const getIncidentDetail = asyncHandler(async (req, res) => {
  const alert = await Alert.findById(req.params.id)
    .populate('owner', 'name email phone emergencyContacts')
    .populate('sourceDevice', 'name type deviceId isOnline batteryLevel settings')
    .populate('fallEventId')
    .populate('delivery.device', 'name type deviceId');

  if (!alert) throw new HttpError(404, 'Incident not found');

  res.json({
    success: true,
    data: serializeIncident(alert),
  });
});

export const updateIncidentStatus = asyncHandler(async (req, res) => {
  const { status, notes } = req.body || {};
  if (!ALLOWED_INCIDENT_UPDATE_STATUSES.includes(status)) {
    throw new HttpError(
      400,
      `status must be one of: ${ALLOWED_INCIDENT_UPDATE_STATUSES.join(', ')}`
    );
  }

  const alert = await Alert.findById(req.params.id);
  if (!alert) throw new HttpError(404, 'Incident not found');

  const previousStatus = alert.status;
  alert.status = status;
  if (['resolved', 'dismissed', 'cancelled'].includes(status)) {
    alert.isHighlighted = false;
  }
  await alert.save();

  if (alert.fallEventId) {
    const fallStatus = status === 'dismissed' ? 'resolved' : status;
    await FallEvent.findByIdAndUpdate(alert.fallEventId, {
      $set: {
        status: fallStatus,
        ...(notes ? { notes: String(notes).trim() } : {}),
      },
    });
  }

  const populated = await Alert.findById(alert._id)
    .populate('owner', 'name email phone')
    .populate('sourceDevice', 'name type deviceId isOnline batteryLevel')
    .populate('fallEventId', 'status confidence impactForce notes sensorData');

  const payload = serializeIncident(populated);
  emitAdminEvent('alert:updated', { incident: payload, previousStatus });
  await recordAudit(req, 'incident.status_updated', 'incident', alert._id, {
    previousStatus,
    status,
    ...(notes ? { notes: String(notes).trim() } : {}),
  });

  res.json({ success: true, data: payload });
});

export const resendIncidentPush = asyncHandler(async (req, res) => {
  const alert = await Alert.findById(req.params.id);
  if (!alert) throw new HttpError(404, 'Incident not found');

  const recipients = await Device.find({ _id: { $in: alert.recipients || [] } }).select('+fcmToken');
  if (!recipients.length) {
    throw new HttpError(400, 'No recipient devices linked to this incident');
  }

  const delivery = await deliverAlertToRecipients({
    recipients,
    alertId: alert._id,
    title: alert.title || 'DropAlert Emergency',
    body: alert.message || 'Admin re-dispatched emergency alert',
    data: {
      type: alert.type === 'emergency' ? 'EMERGENCY_SOS' : 'FALL_ALERT',
      alertId: String(alert._id),
      severity: alert.severity || 'High',
      reDispatchedByAdmin: 'true',
    },
  });

  alert.delivery = delivery;
  if (delivery.some((d) => d.status === 'sent')) {
    alert.status = 'delivered';
  }
  await alert.save();

  await recordAudit(req, 'incident.push_redispatched', 'incident', alert._id, {
    recipientCount: recipients.length,
    sent: delivery.filter((d) => d.status === 'sent').length,
    failed: delivery.filter((d) => d.status === 'failed').length,
  });

  res.json({
    success: true,
    data: {
      incidentId: String(alert._id),
      delivery,
    },
  });
});

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 20, 100);
  const filter = {};

  if (req.query.role && ['user', 'admin'].includes(req.query.role)) {
    filter.role = req.query.role;
  }
  if (req.query.isActive === 'true') {
    filter.isActive = { $ne: false };
  } else if (req.query.isActive === 'false') {
    filter.isActive = false;
  }
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  const userIds = users.map((u) => u._id);
  const [deviceCounts, alertCounts] = await Promise.all([
    Device.aggregate([
      { $match: { owner: { $in: userIds } } },
      { $group: { _id: '$owner', count: { $sum: 1 } } },
    ]),
    Alert.aggregate([
      { $match: { owner: { $in: userIds } } },
      { $group: { _id: '$owner', count: { $sum: 1 } } },
    ]),
  ]);

  const deviceMap = new Map(deviceCounts.map((r) => [String(r._id), r.count]));
  const alertMap = new Map(alertCounts.map((r) => [String(r._id), r.count]));

  res.json({
    success: true,
    data: users.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      phone: u.phone || null,
      avatar: u.avatar || null,
      role: u.role || 'user',
      isActive: u.isActive !== false,
      authProvider: u.googleId ? 'google' : 'password',
      emergencyContacts: (u.emergencyContacts || []).map((c) => ({
        id: String(c._id),
        name: c.name,
        phone: c.phone,
        relation: c.relation || 'Emergency',
        isPrimary: Boolean(c.isPrimary),
      })),
      deviceCount: deviceMap.get(String(u._id)) || 0,
      alertCount: alertMap.get(String(u._id)) || 0,
      lastLoginAt: u.lastLoginAt || null,
      createdAt: u.createdAt,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const updateUser = asyncHandler(async (req, res) => {
  const { role, isActive } = req.body || {};
  const target = await User.findById(req.params.id);
  if (!target) throw new HttpError(404, 'User not found');

  if (String(target._id) === String(req.userId)) {
    if (role && role !== 'admin') {
      throw new HttpError(400, 'You cannot remove your own admin role');
    }
    if (isActive === false) {
      throw new HttpError(400, 'You cannot suspend your own account');
    }
  }

  const changes = {};
  if (role !== undefined) {
    if (!['user', 'admin'].includes(role)) throw new HttpError(400, 'Invalid role');
    changes.role = { from: target.role, to: role };
    target.role = role;
  }
  if (isActive !== undefined) {
    if (typeof isActive !== 'boolean') throw new HttpError(400, 'isActive must be boolean');
    changes.isActive = { from: target.isActive !== false, to: isActive };
    target.isActive = isActive;
  }

  await target.save();
  await recordAudit(req, 'user.updated', 'user', target._id, changes);

  res.json({
    success: true,
    data: {
      id: String(target._id),
      name: target.name,
      email: target.email,
      role: target.role,
      isActive: target.isActive !== false,
    },
  });
});

export const listDevices = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 25, 100);
  const filter = {};

  if (req.query.type && ['phone', 'wearable', 'sensor', 'beacon'].includes(req.query.type)) {
    filter.type = req.query.type;
  }
  if (req.query.isOnline === 'true') filter.isOnline = true;
  else if (req.query.isOnline === 'false') filter.isOnline = false;

  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
    filter.$or = [{ name: rx }, { deviceId: rx }, { model: rx }];
  }

  const [devices, total] = await Promise.all([
    Device.find(filter)
      .sort({ lastSeenAt: -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('owner', 'name email phone')
      .select('+fcmToken'),
    Device.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: devices.map((d) => ({
      id: String(d._id),
      deviceId: d.deviceId,
      name: d.name,
      type: d.type,
      model: d.model || null,
      platform: d.platform,
      isOnline: Boolean(d.isOnline),
      batteryLevel: d.batteryLevel,
      lastActive: d.lastActive,
      lastSeenAt: d.lastSeenAt || d.updatedAt,
      hasFcmToken: Boolean(d.fcmToken),
      settings: d.settings,
      owner: d.owner
        ? { id: String(d.owner._id), name: d.owner.name, email: d.owner.email }
        : null,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

export const listPairings = asyncHandler(async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true';
  const filter = includeInactive ? {} : { active: true };

  const [pairings, activePairCodes] = await Promise.all([
    Pairing.find(filter)
      .sort({ updatedAt: -1 })
      .limit(100)
      .populate({
        path: 'deviceA',
        select: 'name type deviceId isOnline owner',
        populate: { path: 'owner', select: 'name email' },
      })
      .populate({
        path: 'deviceB',
        select: 'name type deviceId isOnline owner',
        populate: { path: 'owner', select: 'name email' },
      }),
    PairCode.countDocuments({ usedAt: null, expiresAt: { $gt: new Date() } }),
  ]);

  res.json({
    success: true,
    data: {
      activePairCodes,
      pairings: pairings.map((p) => ({
        id: String(p._id),
        active: Boolean(p.active),
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        deviceA: p.deviceA
          ? {
              id: String(p.deviceA._id),
              name: p.deviceA.name,
              type: p.deviceA.type,
              isOnline: Boolean(p.deviceA.isOnline),
              owner: p.deviceA.owner
                ? { id: String(p.deviceA.owner._id), name: p.deviceA.owner.name, email: p.deviceA.owner.email }
                : null,
            }
          : null,
        deviceB: p.deviceB
          ? {
              id: String(p.deviceB._id),
              name: p.deviceB.name,
              type: p.deviceB.type,
              isOnline: Boolean(p.deviceB.isOnline),
              owner: p.deviceB.owner
                ? { id: String(p.deviceB.owner._id), name: p.deviceB.owner.name, email: p.deviceB.owner.email }
                : null,
            }
          : null,
      })),
    },
  });
});

export const deletePairing = asyncHandler(async (req, res) => {
  const pairing = await Pairing.findById(req.params.id);
  if (!pairing) throw new HttpError(404, 'Pairing not found');

  pairing.active = false;
  await pairing.save();
  await recordAudit(req, 'pairing.revoked', 'pairing', pairing._id, {
    deviceA: String(pairing.deviceA),
    deviceB: String(pairing.deviceB),
  });

  res.json({ success: true, id: String(pairing._id) });
});

export const getMeshSnapshot = asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [nodes, recentGeoAlerts] = await Promise.all([
    NearbyPresence.find({ isActive: true })
      .sort({ lastSyncedAt: -1 })
      .limit(500)
      .populate('userId', 'name email'),
    Alert.find({
      timestamp: { $gte: since },
      location: { $exists: true, $ne: '' },
    })
      .sort({ timestamp: -1 })
      .limit(100)
      .populate('owner', 'name email')
      .populate('sourceDevice', 'name type'),
  ]);

  const incidentsWithCoords = recentGeoAlerts
    .map((a) => {
      const coords = parseCoordsFromLocation(a.location);
      if (!coords) return null;
      return {
        id: String(a._id),
        title: a.title,
        severity: a.severity,
        type: a.type,
        status: a.status,
        timestamp: a.timestamp,
        deviceName: a.device || a.sourceDevice?.name || 'Device',
        ownerName: a.owner?.name || 'User',
        coords,
      };
    })
    .filter(Boolean);

  res.json({
    success: true,
    data: {
      activeCount: nodes.length,
      nodes: nodes.map((n) => ({
        id: String(n._id),
        lat: n.location.coordinates[1],
        lng: n.location.coordinates[0],
        accuracy: n.accuracy || null,
        radiusPreferenceMeters: n.radiusPreferenceMeters || 3000,
        lastSyncedAt: n.lastSyncedAt,
        user: n.userId
          ? { id: String(n.userId._id), name: n.userId.name, email: n.userId.email }
          : null,
      })),
      incidents: incidentsWithCoords,
    },
  });
});

export const broadcastSystemAlert = asyncHandler(async (req, res) => {
  const { title, message, severity = 'Medium', userId } = req.body || {};
  if (!title || !String(title).trim() || !message || !String(message).trim()) {
    throw new HttpError(400, 'title and message are required');
  }
  if (!ALLOWED_SEVERITIES.includes(severity)) {
    throw new HttpError(400, 'Invalid severity');
  }

  const deviceFilter = userId ? { owner: userId } : { isOnline: true };
  const targetDevices = await Device.find(deviceFilter).select('+fcmToken').limit(500);
  const ownerId = userId || req.userId;

  const alert = await Alert.create({
    owner: ownerId,
    eventId: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    detectedAt: new Date(),
    timestamp: new Date(),
    title: String(title).trim(),
    message: String(message).trim(),
    severity,
    type: 'system',
    status: 'sent',
    device: 'DropAlert Admin Console',
    isHighlighted: false,
    recipients: targetDevices.map((d) => d._id),
    contactsNotified: targetDevices.map((d) => d.name),
  });

  const delivery = targetDevices.length
    ? await deliverAlertToRecipients({
        recipients: targetDevices,
        alertId: alert._id,
        title: alert.title,
        body: alert.message,
        data: {
          type: 'SYSTEM_BROADCAST',
          alertId: String(alert._id),
          severity,
        },
      })
    : [];

  alert.delivery = delivery;
  if (delivery.some((d) => d.status === 'sent')) {
    alert.status = 'delivered';
  }
  await alert.save();

  emitAdminEvent('alert:triggered', {
    id: String(alert._id),
    title: alert.title,
    type: alert.type,
    severity: alert.severity,
  });
  await recordAudit(req, 'system.broadcast_sent', 'system', alert._id, {
    targetScope: userId ? `user:${userId}` : 'all_online_devices',
    recipientCount: targetDevices.length,
    sent: delivery.filter((d) => d.status === 'sent').length,
  });

  res.status(201).json({
    success: true,
    data: {
      id: String(alert._id),
      recipientCount: targetDevices.length,
      sentCount: delivery.filter((d) => d.status === 'sent').length,
      failedCount: delivery.filter((d) => d.status === 'failed').length,
    },
  });
});

export const getSystemHealth = asyncHandler(async (req, res) => {
  const recentFailures = await Alert.find({ 'delivery.status': 'failed' })
    .sort({ updatedAt: -1 })
    .limit(15)
    .select('title type severity timestamp delivery')
    .populate('delivery.device', 'name deviceId');

  const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const mem = process.memoryUsage();

  res.json({
    success: true,
    data: {
      apiStatus: 'healthy',
      database: dbStates[mongoose.connection.readyState] || 'unknown',
      firebaseConfigured: Boolean(messaging),
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      },
      config: {
        deviceOfflineMinutes: Number(process.env.DEVICE_OFFLINE_MINUTES || 10),
        nearbyTtlMinutes: Number(process.env.NEARBY_TTL_MINUTES || 30),
        pairCodeTtlMinutes: Number(process.env.PAIR_CODE_TTL_MINUTES || 10),
      },
      recentFailures: recentFailures.map((a) => ({
        alertId: String(a._id),
        title: a.title,
        severity: a.severity,
        timestamp: a.timestamp,
        failedDeliveries: (a.delivery || [])
          .filter((d) => d.status === 'failed')
          .map((d) => ({
            deviceName: d.device?.name || 'Device',
            deviceId: d.device?.deviceId || null,
            at: d.at,
          })),
      })),
    },
  });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 25, 100);
  const filter = {};
  if (req.query.targetType) {
    filter.targetType = String(req.query.targetType);
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actor', 'name email'),
    AuditLog.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: logs.map((l) => ({
      id: String(l._id),
      action: l.action,
      targetType: l.targetType,
      targetId: l.targetId || null,
      details: l.details || {},
      ip: l.ip || null,
      actor: l.actor
        ? { id: String(l.actor._id), name: l.actor.name, email: l.actor.email }
        : { email: l.actorEmail || 'system' },
      createdAt: l.createdAt,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});
