import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';

function readArg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const email = (readArg('--email') || process.env.ADMIN_EMAIL || '').toLowerCase().trim();
const password = readArg('--password') || process.env.ADMIN_PASSWORD || '';
const name = (readArg('--name') || process.env.ADMIN_NAME || 'DropAlert Admin').trim();

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required in Backend/.env');
  process.exit(1);
}
if (!email) {
  console.error('Usage: node src/scripts/seedAdmin.js --email <email> [--password <password>] [--name <name>]');
  process.exit(1);
}

try {
  await connectDB();
  let user = await User.findOne({ email }).select('+passwordHash');

  if (user) {
    user.role = 'admin';
    user.isActive = true;
    if (password) {
      if (password.length < 6) throw new Error('Password must be at least 6 characters');
      user.passwordHash = await bcrypt.hash(password, 12);
    }
    await user.save();
    console.log(`Promoted existing user to admin: ${user.email}`);
  } else {
    if (!password || password.length < 6) {
      throw new Error('Password (6+ chars) is required when creating a new admin user');
    }
    user = await User.create({
      name,
      email,
      role: 'admin',
      isActive: true,
      passwordHash: await bcrypt.hash(password, 12),
    });
    console.log(`Created new admin user: ${user.email}`);
  }
} catch (err) {
  console.error('Seed admin failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
