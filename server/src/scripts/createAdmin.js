import mongoose from 'mongoose';
import readline from 'readline/promises';
import { stdin, stdout } from 'process';
import { connectDb } from '../db/connect.js';
import AdminUser from '../models/AdminUser.js';

async function run() {
  await connectDb();

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  let e = email, p = password;

  if (!e || !p) {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    e = e || (await rl.question('Admin email: '));
    p = p || (await rl.question('Password (min 10 chars): '));
    rl.close();
  }

  if (!e || !p || p.length < 10) {
    console.error('Email required and password must be at least 10 characters.');
    process.exit(1);
  }

  const passwordHash = await AdminUser.hash(p);
  await AdminUser.findOneAndUpdate(
    { email: e.toLowerCase() },
    { email: e.toLowerCase(), passwordHash, role: 'ADMIN', active: true, name: 'Administrator' },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  console.log(`Admin ready: ${e}`);
  await mongoose.connection.close();
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
