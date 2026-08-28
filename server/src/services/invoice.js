import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import env from '../config/env.js';
import { inr } from '../utils/money.js';

const OUT_DIR = process.env.INVOICE_DIR || path.join(process.cwd(), 'invoices');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

export function invoicePath(bookingId) {
  return path.join(OUT_DIR, `${bookingId}.pdf`);
}

export function invoiceUrl(bookingId) {
  return `${env.publicUrl}/invoices/${bookingId}.pdf`;
}

/**
 * Savaari-style invoice. Corporate bookings get 'TAX INVOICE' with the GST
 * breakdown and SAC code; retail gets 'NON-TAX INVOICE' with neither.
 */
export function generateInvoice(booking) {
  return new Promise((resolve, reject) => {
    const corporate = booking.invoiceType === 'CORPORATE';
    const file = invoicePath(booking.bookingId);
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const stream = fs.createWriteStream(file);

    stream.on('finish', () => resolve(file));
    stream.on('error', reject);
    doc.pipe(stream);

    const L = 42;
    const R = 553;
    const W = R - L;

    doc.font('Helvetica-Bold').fontSize(16).text(corporate ? 'TAX INVOICE' : 'NON-TAX INVOICE', L, 44, {
      width: W, align: 'center'
    });
    doc.moveTo(L, 68).lineTo(R, 68).lineWidth(1).stroke();

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0B3D91').text(env.business.name, L, 82);
    doc.fillColor('#000').font('Helvetica').fontSize(8.5);
    doc.text(env.business.address, 320, 82, { width: 233, align: 'right' });
    doc.text(`GSTIN # ${env.business.gstin}`, 320, 94, { width: 233, align: 'right' });
    if (corporate) doc.text(`SAC: ${env.business.sacCode}`, 320, 106, { width: 233, align: 'right' });

    let y = 130;
    const bar = (label) => {
      doc.rect(L, y, W, 16).fill('#E8EDF5');
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(9).text(label, L, y + 4, { width: W, align: 'center' });
      y += 16;
      doc.font('Helvetica').fontSize(8.5);
    };
    const row = (label, value, x = L + 6, w = 250) => {
      doc.font('Helvetica').fontSize(8.5).fillColor('#333').text(label, x, y, { width: 80 });
      doc.fillColor('#000').text(`: ${value ?? '-'}`, x + 82, y, { width: w - 82 });
      y += 13;
    };

    bar('Customer Details');
    const yStart = y + 4;
    y = yStart;
    row('Name', booking.customer.name);
    row('Phone', `+${booking.customer.phone}`);
    if (booking.customer.email) row('Email', booking.customer.email);
    if (corporate) {
      row('Company', booking.customer.companyName);
      if (booking.customer.gstin) row('GSTIN', booking.customer.gstin);
    }

    let yRight = yStart;
    const rrow = (label, value) => {
      doc.font('Helvetica').fontSize(8.5).fillColor('#333').text(label, 320, yRight, { width: 70 });
      doc.fillColor('#000').text(`: ${value ?? '-'}`, 392, yRight, { width: 161 });
      yRight += 13;
    };
    rrow('Invoice #', booking.invoiceNo);
    rrow('Billed on', new Date(booking.invoiceIssuedAt || Date.now()).toLocaleDateString('en-IN'));
    rrow('Booking ID', booking.bookingId);
    rrow('Payment', booking.paymentMode === 'CASH' ? 'Pay on completion' : 'Paid online');

    y = Math.max(y, yRight) + 8;

    bar('Trip Details');
    y += 4;
    const tripTop = y;
    row('Trip Type', booking.tripType.replace('_', ' '));
    row('Vehicle', `${booking.vehicle?.name || '-'} (${booking.vehicle?.seats || '-'} seats)`);
    row('Pick Up', booking.pickup);
    if (booking.drop) row('Drop', booking.drop);
    if (booking.viaStops?.length) row('Via', booking.viaStops.join(' → '));
    row('Start', `${booking.pickupDate} ${booking.pickupTime}`);
    if (booking.returnAt) row('Return', `${booking.returnDate} ${booking.returnTime}`);
    if (booking.localPackage) row('Package', booking.localPackage.replace('_', ' hrs / ') + ' km');
    if (booking.flightNumber) row('Flight', booking.flightNumber);
    row('Passengers', booking.passengers);

    // Amount panel on the right
    let ay = tripTop;
    const arow = (label, value, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
      doc.text(label, 320, ay, { width: 120 });
      doc.text(value, 440, ay, { width: 113, align: 'right' });
      ay += 14;
    };
    doc.rect(312, tripTop - 20, 241, 16).fill('#E8EDF5');
    doc.fillColor('#000').font('Helvetica-Bold').fontSize(9)
      .text('Amount', 312, tripTop - 16, { width: 241, align: 'center' });
    doc.fillColor('#000');

    arow('Base Fare', inr(booking.fare.baseFare));
    if (booking.fare.surgeFee > 0) arow('Surge Fee (5%)', inr(booking.fare.surgeFee));
    if (corporate) {
      arow('CGST (2.5%)', inr(booking.fare.cgst));
      arow('SGST (2.5%)', inr(booking.fare.sgst));
    }
    doc.moveTo(320, ay).lineTo(553, ay).lineWidth(0.5).stroke();
    ay += 5;
    arow(booking.paymentMode === 'CASH' ? 'Total Payable' : 'Total Amount Paid', inr(booking.fare.total), true);

    y = Math.max(y, ay) + 18;
    doc.rect(L, y, W, 0.8).fill('#999');
    y += 14;

    doc.fillColor('#000').font('Helvetica').fontSize(8).text('For ' + env.business.name, L, y, {
      width: W, align: 'right'
    });
    y += 22;

    doc.font('Helvetica-Bold').fontSize(9).text('Terms & Conditions', L, y);
    y += 12;
    doc.font('Helvetica').fontSize(7.5).fillColor('#333');
    [
      'All road tolls, airport entry charges, parking charges and state taxes are charged extra as per actuals and are payable directly to the concerned authority or the driver.',
      'Extra kilometres beyond the selected package are billed at the vehicle\'s per-km rate.',
      'At the end of the trip, please check and take all your belongings with you.',
      'Any discrepancy regarding the bill amount must be raised within 24 hours of this invoice.',
      'This is an electronically generated invoice and does not require a physical signature.',
      'Subject to the jurisdiction of the courts of Bangalore, Karnataka.'
    ].forEach((t) => {
      doc.text(`•  ${t}`, L, y, { width: W });
      y = doc.y + 3;
    });

    doc.end();
  });
}
