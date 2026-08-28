import express from 'express';
import mongoose from 'mongoose';
import dayjs from 'dayjs';
import AdminUser from '../models/AdminUser.js';
import Booking from '../models/Booking.js';
import Vehicle from '../models/Vehicle.js';
import Conversation from '../models/Conversation.js';
import MessageLog from '../models/MessageLog.js';
import { signToken, requireAuth, requireAdmin } from '../middleware/auth.js';
import { cancellationQuote } from '../services/fare.js';
import { refund } from '../services/payment.js';
import { issueInvoice, sendInvoiceDoc } from '../bot/states/payment.js';
import * as wa from '../whatsapp/client.js';
import { forceUnlock } from '../bot/session.js';
import logger from '../utils/logger.js';

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ------------------------------------------------------------------ auth */

router.post('/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });

  const user = await AdminUser.findOne({ email: String(email).toLowerCase(), active: true });
  if (!user || !(await user.verify(password))) {
    return res.status(401).json({ error: 'That email and password do not match.' });
  }

  user.lastLoginAt = new Date();
  await user.save();

  res.json({ token: signToken(user), user: { email: user.email, name: user.name, role: user.role } });
}));

router.get('/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

/* ---------------------------------------------------------------- stats */

router.get('/stats', requireAuth, wrap(async (_req, res) => {
  const since = dayjs().subtract(30, 'day').toDate();
  const today = dayjs().startOf('day').toDate();

  const [byStatus, revenue, todayCount, activeChats, upcoming] = await Promise.all([
    Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Booking.aggregate([
      { $match: { paymentStatus: 'PAID', createdAt: { $gte: since } } },
      { $group: { _id: null, total: { $sum: '$fare.total' }, count: { $sum: 1 } } }
    ]),
    Booking.countDocuments({ createdAt: { $gte: today } }),
    Conversation.countDocuments({ lastInboundAt: { $gte: dayjs().subtract(1, 'hour').toDate() } }),
    Booking.countDocuments({ status: { $in: ['CONFIRMED', 'ALLOCATED'] }, pickupAt: { $gte: new Date() } })
  ]);

  res.json({
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])),
    revenue30d: revenue[0]?.total || 0,
    paidBookings30d: revenue[0]?.count || 0,
    bookingsToday: todayCount,
    activeChats,
    upcomingTrips: upcoming
  });
}));

/* ------------------------------------------------------------- bookings */

router.get('/bookings', requireAuth, wrap(async (req, res) => {
  const { status, q, page = 1, limit = 25, from, to } = req.query;
  const filter = {};

  if (status) filter.status = status;
  if (from || to) {
    filter.pickupAt = {};
    if (from) filter.pickupAt.$gte = new Date(from);
    if (to) filter.pickupAt.$lte = new Date(to);
  }
  if (q) {
    const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { bookingId: rx }, { 'customer.name': rx }, { 'customer.phone': rx },
      { pickup: rx }, { drop: rx }, { waId: rx }
    ];
  }

  const perPage = Math.min(parseInt(limit, 10) || 25, 100);
  const [items, total] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1 }).skip((page - 1) * perPage).limit(perPage).lean(),
    Booking.countDocuments(filter)
  ]);

  res.json({ items, total, page: Number(page), pages: Math.ceil(total / perPage) });
}));

router.get('/bookings/:bookingId', requireAuth, wrap(async (req, res) => {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId }).lean();
  if (!booking) return res.status(404).json({ error: 'No booking with that ID.' });
  res.json(booking);
}));

router.patch('/bookings/:bookingId/status', requireAuth, wrap(async (req, res) => {
  const { status, note } = req.body || {};
  const booking = await Booking.findOne({ bookingId: req.params.bookingId });
  if (!booking) return res.status(404).json({ error: 'No booking with that ID.' });

  booking.setStatus(status, req.user.email, note || '');
  await booking.save();

  const copy = {
    ALLOCATED: 'Your driver has been assigned.',
    EN_ROUTE: 'Your driver is on the way to the pickup point.',
    ONGOING: 'Your trip has started. Have a good journey.',
    COMPLETED: 'Your trip is complete. Thank you for riding with us.'
  };
  if (copy[status]) {
    await wa.sendText(booking.waId, `*${booking.bookingId}*\n${copy[status]}`).catch(() => {});
  }
  if (status === 'COMPLETED') {
    await issueInvoice(booking);
    await booking.save();
    await sendInvoiceDoc(booking.waId, booking).catch(() => {});
  }

  res.json(booking);
}));

router.patch('/bookings/:bookingId/driver', requireAuth, wrap(async (req, res) => {
  const { name, phone, vehicleNumber } = req.body || {};
  const booking = await Booking.findOne({ bookingId: req.params.bookingId });
  if (!booking) return res.status(404).json({ error: 'No booking with that ID.' });

  booking.driver = { name, phone, vehicleNumber, allocatedAt: new Date() };
  booking.setStatus('ALLOCATED', req.user.email, `Driver ${name} assigned`);
  await booking.save();

  await wa.sendText(booking.waId, [
    `*${booking.bookingId}* — your driver is assigned.`,
    '',
    `👤 ${name}`,
    `📞 +${phone}`,
    vehicleNumber ? `🚗 ${vehicleNumber}` : null,
    '',
    'The driver will call you before pickup.'
  ].filter(Boolean).join('\n')).catch(() => {});

  res.json(booking);
}));

router.post('/bookings/:bookingId/cancel', requireAuth, wrap(async (req, res) => {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId });
  if (!booking) return res.status(404).json({ error: 'No booking with that ID.' });

  const quote = cancellationQuote(booking);
  const refundAmount = req.body?.refundAmount != null ? Number(req.body.refundAmount) : quote.refund;

  booking.setStatus('CANCELLED', req.user.email, req.body?.reason || 'Cancelled by our team');
  booking.cancellation = {
    cancelledAt: new Date(),
    cancelledBy: req.user.email,
    reason: req.body?.reason || '',
    feeAmount: quote.fee,
    refundAmount
  };

  if (booking.paymentStatus === 'PAID' && refundAmount > 0 && booking.razorpay.paymentId) {
    try {
      const r = await refund(booking.razorpay.paymentId, refundAmount, { bookingId: booking.bookingId });
      booking.razorpay.refundId = r.id;
      booking.paymentStatus = 'REFUND_PENDING';
    } catch (err) {
      logger.error({ err: err.message }, 'admin refund failed');
      return res.status(502).json({ error: `Booking not cancelled — the refund failed: ${err.message}` });
    }
  }

  await booking.save();
  await wa.sendText(booking.waId,
    `*${booking.bookingId}* has been cancelled by our team.${refundAmount > 0 ? ` A refund of ₹${refundAmount} is on its way and takes 5–7 business days.` : ''}`)
    .catch(() => {});

  res.json(booking);
}));

router.post('/bookings/:bookingId/message', requireAuth, wrap(async (req, res) => {
  const { text } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ error: 'Type a message to send.' });

  const booking = await Booking.findOne({ bookingId: req.params.bookingId });
  if (!booking) return res.status(404).json({ error: 'No booking with that ID.' });

  const out = await wa.sendText(booking.waId, text.trim());
  if (!out.ok) return res.status(502).json({ error: out.error });
  res.json({ ok: true });
}));

/* ---------------------------------------------------------- conversations */

router.get('/conversations', requireAuth, wrap(async (req, res) => {
  const filter = req.query.handoff === 'true' ? { handoffToAgent: true } : {};
  const items = await Conversation.find(filter).sort({ lastInboundAt: -1 }).limit(100).lean();
  res.json({ items });
}));

router.get('/conversations/:waId/messages', requireAuth, wrap(async (req, res) => {
  const items = await MessageLog.find({ waId: req.params.waId })
    .sort({ createdAt: -1 }).limit(100).lean();
  res.json({ items: items.reverse() });
}));

router.post('/conversations/:waId/message', requireAuth, wrap(async (req, res) => {
  const { text } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ error: 'Type a message to send.' });

  const out = await wa.sendText(req.params.waId, text.trim());
  if (!out.ok) return res.status(502).json({ error: out.error });
  res.json({ ok: true });
}));

router.post('/conversations/:waId/release', requireAuth, wrap(async (req, res) => {
  await Conversation.updateOne({ waId: req.params.waId }, { $set: { handoffToAgent: false } });
  await forceUnlock(req.params.waId);
  await wa.sendText(req.params.waId, 'You are back with the booking assistant. Type *menu* to see the options.').catch(() => {});
  res.json({ ok: true });
}));

/* -------------------------------------------------------------- vehicles */

router.get('/vehicles', requireAuth, wrap(async (_req, res) => {
  res.json({ items: await Vehicle.find().sort({ category: 1, sortOrder: 1 }).lean() });
}));

router.post('/vehicles', requireAuth, requireAdmin, wrap(async (req, res) => {
  res.status(201).json(await Vehicle.create(req.body));
}));

router.patch('/vehicles/:id', requireAuth, requireAdmin, wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Bad vehicle id.' });
  const v = await Vehicle.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!v) return res.status(404).json({ error: 'No vehicle with that id.' });
  res.json(v);
}));

router.delete('/vehicles/:id', requireAuth, requireAdmin, wrap(async (req, res) => {
  await Vehicle.findByIdAndUpdate(req.params.id, { active: false });
  res.json({ ok: true });
}));

export default router;
