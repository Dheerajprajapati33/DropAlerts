import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actorEmail: { type: String, trim: true },
    action: { type: String, required: true, trim: true, index: true },
    targetType: {
      type: String,
      enum: ['user', 'device', 'pairing', 'incident', 'fall_event', 'alert', 'system'],
      required: true,
    },
    targetId: { type: String, trim: true },
    details: { type: mongoose.Schema.Types.Mixed },
    ip: { type: String, trim: true },
  },
  { timestamps: true }
);

schema.index({ createdAt: -1 });

export default mongoose.model('AuditLog', schema);
