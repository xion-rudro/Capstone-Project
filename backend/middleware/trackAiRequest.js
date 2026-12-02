import mongoose from 'mongoose';

const aiRequestSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, required: true, maxlength: 100 },
    status: { type: String, enum: ['success', 'failed'], required: true },
    statusCode: { type: Number, required: true },
    durationMs: { type: Number, required: true, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

aiRequestSchema.index({ createdAt: -1 });

const AiRequest = mongoose.model('AiRequest', aiRequestSchema);
export default AiRequest;
