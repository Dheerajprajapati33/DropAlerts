import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import {
  getOverview,
  listIncidents,
  getIncidentDetail,
  updateIncidentStatus,
  resendIncidentPush,
  listUsers,
  updateUser,
  listDevices,
  listPairings,
  deletePairing,
  getMeshSnapshot,
  broadcastSystemAlert,
  getSystemHealth,
  listAuditLogs,
} from '../controllers/adminController.js';

const router = Router();

router.use(auth, requireAdmin);

router.get('/overview', getOverview);
router.get('/incidents', listIncidents);
router.get('/incidents/:id', getIncidentDetail);
router.patch('/incidents/:id', updateIncidentStatus);
router.post('/incidents/:id/resend', resendIncidentPush);
router.get('/users', listUsers);
router.patch('/users/:id', updateUser);
router.get('/devices', listDevices);
router.get('/pairings', listPairings);
router.delete('/pairings/:id', deletePairing);
router.get('/nearby/mesh', getMeshSnapshot);
router.post('/notifications/broadcast', broadcastSystemAlert);
router.get('/system/health', getSystemHealth);
router.get('/audit-logs', listAuditLogs);

export default router;
