const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'editor', 'admin'], default: 'user' },
    preferredLanguage: { type: String, enum: ['en', 'hi', 'kn'], default: 'en' },
    savedBasicAnswers: { type: mongoose.Schema.Types.Mixed, select: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
