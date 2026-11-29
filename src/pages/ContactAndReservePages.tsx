import React, { useState } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin, MessageCircle, Navigation, Phone, Send, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatTime12h, isOpenNowIST } from '../utils/format';

export const ContactPage: React.FC = () => {
  const { restaurant } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('General Inquiry');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const openNow = restaurant ? isOpenNowIST(restaurant.openingTime, restaurant.closingTime) : true;
  const fullAddress = restaurant
    ? `${restaurant.address}, ${restaurant.city}, ${restaurant.state} ${restaurant.postalCode}`
    : 'Jewargi Road, 1-1851/3/5, near Banjara Circle, Uday Nagar, Kalaburagi, Karnataka 585102';

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, email, subject, message }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not send message');
      setSent(true);
      setName('');
      setPhone('');
      setEmail('');
      setMessage('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send inquiry.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
      <div className="pb-8 border-b border-[#E5DDD0]">
        <p className="text-xs font-medium text-[#9A5B1F]">Visit Us in Kalaburagi (Gulbarga)</p>
        <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1A1714] mt-1">Contact & Location</h1>
        <p className="text-sm text-[#574E46] mt-2 max-w-2xl">
          Find Venkatgiri Restaurant near Banjara Circle on Jewargi Road for vegetarian North Indian, South Indian,
          Chinese, and Biryani dining in Gulbarga.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Location Details & Embedded Map */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 bg-white border border-[#E5DDD0] rounded-xl space-y-5">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#9A5B1F] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">
                  {restaurant?.name || 'Venkatgiri Restaurant'}
                </h2>
                <p className="text-sm text-[#574E46] mt-1">{fullAddress}</p>
                <p className="text-xs text-[#857A6E] mt-1">
                  {restaurant?.verificationFlags.address
                    ? 'Address verified by outlet owner.'
                    : 'Candidate Jewargi Road listing — pending final owner confirmation.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#EFE8DC] text-sm">
              <div className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-[#9A5B1F] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#7D7267]">Phone</p>
                  <a
                    href={`tel:${(restaurant?.phone || '+919902109444').replace(/\s+/g, '')}`}
                    className="font-medium text-[#1A1714] hover:text-[#9A5B1F] tabular-nums"
                  >
                    {restaurant?.phone || '+91 99021 09444'}
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#9A5B1F] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#7D7267]">Opening Hours ({openNow ? 'Open Now' : 'Closed'})</p>
                  <p className="font-medium text-[#1A1714] tabular-nums">
                    {formatTime12h(restaurant?.openingTime)} – {formatTime12h(restaurant?.closingTime)} Daily
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={
                  restaurant?.publicListingSnapshot.googleMapsUrl ||
                  'https://www.google.com/maps/search/?api=1&query=Venkatgiri+Restaurant+Jewargi+Road+Kalaburagi'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1A1714] text-[#FAF7F2] rounded-lg hover:bg-[#9A5B1F] transition-colors"
              >
                <Navigation className="w-4 h-4" />
                <span>Get Directions</span>
              </a>
              <a
                href={`tel:${(restaurant?.phone || '+919902109444').replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#D4C8B8] text-[#1A1714] rounded-lg hover:border-[#1A1714]"
              >
                <Phone className="w-4 h-4" />
                <span>Call Restaurant</span>
              </a>
              {restaurant?.whatsappEnabled && restaurant.whatsappNumber && (
                <a
                  href={`https://wa.me/${restaurant.whatsappNumber.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1E7E34] text-white rounded-lg hover:bg-[#166528]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          </div>

          {/* Embedded Google Map */}
          <div className="rounded-xl overflow-hidden border border-[#E5DDD0] bg-[#EFE8DC] h-80">
            <iframe
              title="Venkatgiri Restaurant Kalaburagi Map"
              width="100%"
              height="100%"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(
                'Venkatgiri Restaurant, Jewargi Road, Banjara Circle, Kalaburagi, Karnataka'
              )}&t=&z=16&ie=UTF8&iwloc=&output=embed`}
              className="border-0 w-full h-full"
            />
          </div>
        </div>

        {/* Contact Inquiry Form */}
        <div className="lg:col-span-5">
          <form onSubmit={handleContactSubmit} className="p-6 bg-white border border-[#E5DDD0] rounded-xl space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Send an Inquiry</h2>
            <p className="text-xs text-[#6F655B]">
              Questions about group dining, catering enquiries, or feedback? Reach our management desk directly.
            </p>
            {sent ? (
              <div className="p-5 bg-[#F2F7F1] border border-[#CFE2CC] rounded-lg space-y-2 text-sm text-[#1E5629]">
                <p className="font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Inquiry Received</span>
                </p>
                <p className="text-xs">Thank you for contacting Venkatgiri Restaurant. Our team will respond shortly.</p>
                <button
                  type="button"
                  onClick={() => setSent(false)}
                  className="text-xs underline font-medium cursor-pointer"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone (+91)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
                  />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email (optional)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
                  />
                </div>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
                >
                  <option value="General Inquiry">General Inquiry</option>
                  <option value="Group & Family Dining">Group & Family Dining</option>
                  <option value="Bulk / Event Orders">Bulk / Event Orders</option>
                  <option value="Feedback">Feedback</option>
                </select>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write your message here..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
                />
                {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full py-3 bg-[#B45309] text-white text-sm font-semibold rounded-lg hover:bg-[#92400E] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{sending ? 'Sending...' : 'Send Message'}</span>
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};

const TIME_SLOTS = [
  '08:00',
  '09:30',
  '12:30',
  '13:30',
  '14:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
  '21:30',
];

export const ReservePage: React.FC = () => {
  const today = new Date().toISOString().slice(0, 10);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [reservationDate, setReservationDate] = useState(today);
  const [timeSlot, setTimeSlot] = useState('19:30');
  const [guestCount, setGuestCount] = useState(4);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<{
    id: number;
    tableLabel: string;
    section: string;
    reservationDate: string;
    timeSlot: string;
    guestCount: number;
    customerName: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          reservationDate,
          timeSlot,
          guestCount,
          specialInstructions,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not confirm reservation.');
      setConfirmed(json.reservation);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to book table.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="pb-8 border-b border-[#E5DDD0] space-y-2">
        <p className="text-xs font-medium text-[#9A5B1F]">Real-Time Floor Availability · Double-Booking Protected</p>
        <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1A1714]">Reserve a Table</h1>
        <p className="text-sm text-[#574E46]">
          Select your preferred dining date, slot, and party size. Our system assigns an available table automatically.
        </p>
      </div>

      {confirmed ? (
        <div className="mt-10 p-8 bg-white border border-[#D4E2D0] rounded-xl space-y-5">
          <div className="flex items-center gap-3 text-[#1E7E34]">
            <CheckCircle2 className="w-6 h-6" />
            <h2 className="font-serif text-3xl font-semibold text-[#1A1714]">Reservation Confirmed</h2>
          </div>
          <p className="text-sm text-[#574E46]">
            We look forward to hosting you at Venkatgiri Restaurant, Jewargi Road, Kalaburagi.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-[#FAF7F2] border border-[#E5DDD0] rounded-lg text-sm">
            <div>
              <p className="text-xs text-[#7D7267]">Guest</p>
              <p className="font-semibold text-[#1A1714] mt-0.5">{confirmed.customerName}</p>
            </div>
            <div>
              <p className="text-xs text-[#7D7267]">Assigned Table</p>
              <p className="font-semibold text-[#9A5B1F] mt-0.5">
                {confirmed.tableLabel} ({confirmed.section})
              </p>
            </div>
            <div>
              <p className="text-xs text-[#7D7267]">Date & Time</p>
              <p className="font-mono font-semibold text-[#1A1714] mt-0.5 tabular-nums">
                {confirmed.reservationDate} · {formatTime12h(confirmed.timeSlot)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#7D7267]">Party Size</p>
              <p className="font-mono font-semibold text-[#1A1714] mt-0.5 tabular-nums">
                {confirmed.guestCount} Guests
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmed(null)}
            className="px-5 py-2.5 text-sm font-medium bg-[#1A1714] text-white rounded-lg cursor-pointer"
          >
            Book Another Table
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-10 p-6 sm:p-8 bg-white border border-[#E5DDD0] rounded-xl space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#574E46]">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#9A5B1F]" />
                <span>Date</span>
              </span>
              <input
                type="date"
                min={today}
                required
                value={reservationDate}
                onChange={(e) => setReservationDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg text-[#1A1714]"
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium text-[#574E46]">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#9A5B1F]" />
                <span>Time Slot</span>
              </span>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg text-[#1A1714]"
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {formatTime12h(slot)}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-medium text-[#574E46]">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#9A5B1F]" />
                <span>Guests</span>
              </span>
              <select
                value={guestCount}
                onChange={(e) => setGuestCount(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg text-[#1A1714]"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Guest' : 'Guests'}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Full Name"
              className="px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
            />
            <input
              type="tel"
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Mobile Number (+91)"
              className="px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
            />
            <input
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="Email (optional)"
              className="px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
            />
          </div>

          <textarea
            rows={3}
            value={specialInstructions}
            onChange={(e) => setSpecialInstructions(e.target.value)}
            placeholder="Special seating requests, high chair, celebration notes, or dietary preferences..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
          />

          {error && <p className="text-sm text-[#B91C1C] font-medium">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-8 py-3 bg-[#B45309] text-white text-sm font-semibold rounded-lg hover:bg-[#92400E] transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Checking Availability...' : 'Confirm Table Reservation'}
          </button>
        </form>
      )}
    </div>
  );
};
