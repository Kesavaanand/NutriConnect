// Working hours for EVERY dietician / nutritionist (13 hours a day):
//   8:00 AM – 1:00 PM  (5 one-hour slots)
//   1:00 PM – 2:00 PM  break, no appointments
//   2:00 PM – 10:00 PM (8 one-hour slots; the last one is 9:00 – 10:00 PM)
// Plain module: used by both the server and the browser.
export const WORKING_SLOTS = ['08:00', '09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];
export const MORNING_SLOTS = WORKING_SLOTS.slice(0, 5);
export const EVENING_SLOTS = WORKING_SLOTS.slice(5);
export const WORKING_HOURS_LABEL = '8:00 AM – 1:00 PM and 2:00 PM – 10:00 PM';
export const BREAK_LABEL = '1:00 PM – 2:00 PM break';
// A 1-hour slot can still be booked until this many minutes after it starts (7:00 PM slot → until 7:20 PM).
// The free 10-minute trial must be booked before its slot starts (its start window is only 10 minutes).
export const LATE_BOOKING_MINUTES = 20;
// An unpaid booking holds its time slot for this long, then the slot is released for others
export const PAYMENT_HOLD_MINUTES = 15;
