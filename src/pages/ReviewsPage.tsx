import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, MessageSquare, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ReviewRecord } from '../types';
import { formatIndianDateTime } from '../utils/format';

interface ReviewsResponse {
  reviews: ReviewRecord[];
  total: number;
  avgRating: number;
  distribution: Array<{ stars: number; count: number }>;
}

export const ReviewsPage: React.FC = () => {
  const { restaurant } = useApp();
  const [data, setData] = useState<ReviewsResponse>({
    reviews: [],
    total: 0,
    avgRating: 0,
    distribution: [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: 0 })),
  });
  const [loading, setLoading] = useState(true);

  const [customerName, setCustomerName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [rating, setRating] = useState(5);
  const [foodRating, setFoodRating] = useState(5);
  const [serviceRating, setServiceRating] = useState(5);
  const [cleanlinessRating, setCleanlinessRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState('');
  const [submitErr, setSubmitErr] = useState('');

  const loadReviews = useCallback(async () => {
    try {
      const res = await fetch('/api/reviews');
      const json = await res.json();
      if (Array.isArray(json.reviews)) setData(json);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitMsg('');
    setSubmitErr('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          orderNumber,
          rating,
          foodRating,
          serviceRating,
          cleanlinessRating,
          comment,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit review');
      setSubmitMsg('Thank you! Your review has been published.');
      setCustomerName('');
      setOrderNumber('');
      setComment('');
      await loadReviews();
    } catch (err: unknown) {
      setSubmitErr(err instanceof Error ? err.message : 'Unable to post review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
      <div className="pb-8 border-b border-[#E5DDD0]">
        <p className="text-xs font-medium text-[#9A5B1F]">Genuine Guest Feedback</p>
        <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1A1714] mt-1">
          Reviews & Testimonials
        </h1>
        <p className="text-sm text-[#574E46] mt-2 max-w-2xl">
          We never fabricate guest reviews or testimonials. Below you will find verified dining reviews submitted
          through our platform alongside direct links to public third-party listings.
        </p>
      </div>

      {/* Overview Split: Public Directory Snapshot + Platform Verified Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-6">
          {/* Public Directory Snapshot */}
          <div className="p-6 bg-[#161412] text-[#FAF7F2] rounded-xl space-y-4">
            <p className="text-xs text-[#D99B52]">Public Third-Party Directory Snapshot</p>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-4xl font-semibold tabular-nums">
                {restaurant?.publicListingSnapshot.googleRating || 3.9}
              </span>
              <span className="text-sm text-[#BFB5A8]">/ 5.0</span>
            </div>
            <p className="text-xs text-[#A99F93] leading-relaxed tabular-nums">
              Based on approximately {(restaurant?.publicListingSnapshot.googleReviewCount || 3222).toLocaleString('en-IN')}{' '}
              public Google reviews for the candidate Jewargi Road / Banjara Circle listing. Read original guest reviews
              directly on public platforms:
            </p>
            <div className="flex flex-wrap gap-3 pt-2 text-xs">
              <a
                href={restaurant?.publicListingSnapshot.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#E2B072] hover:underline"
              >
                <span>Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={restaurant?.publicListingSnapshot.zomatoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#E2B072] hover:underline"
              >
                <span>Zomato</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={restaurant?.publicListingSnapshot.tripadvisorUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#E2B072] hover:underline"
              >
                <span>Tripadvisor</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={restaurant?.publicListingSnapshot.districtUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#E2B072] hover:underline"
              >
                <span>District</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Direct Platform Rating Distribution */}
          <div className="p-6 bg-white border border-[#E5DDD0] rounded-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Direct Dining Reviews</h2>
              <span className="font-mono text-lg font-semibold text-[#9A5B1F] tabular-nums">
                {data.total > 0 ? `${data.avgRating} / 5` : 'No reviews yet'}
              </span>
            </div>
            <div className="space-y-2">
              {data.distribution.map((row) => {
                const pct = data.total > 0 ? Math.round((row.count / data.total) * 100) : 0;
                return (
                  <div key={row.stars} className="flex items-center gap-3 text-xs">
                    <span className="w-10 font-mono text-[#574E46] tabular-nums">{row.stars} ★</span>
                    <div className="flex-1 h-2 bg-[#EFE8DC] rounded-full overflow-hidden">
                      <div className="h-full bg-[#B45309]" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-8 text-right font-mono text-[#6F655B] tabular-nums">{row.count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Submit New Review Form */}
          <form onSubmit={handleSubmit} className="p-6 bg-white border border-[#E5DDD0] rounded-xl space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Share Your Experience</h2>
            <p className="text-xs text-[#6F655B]">
              Dined with us? Enter your order number (optional) to receive a Verified Order indicator.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Your Name"
                className="px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
              />
              <input
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="Order # (e.g. VG-261129-A1B2)"
                className="px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg font-mono uppercase"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                { label: 'Overall Rating', value: rating, setter: setRating },
                { label: 'Food Quality', value: foodRating, setter: setFoodRating },
                { label: 'Service', value: serviceRating, setter: setServiceRating },
                { label: 'Cleanliness', value: cleanlinessRating, setter: setCleanlinessRating },
              ].map((field) => (
                <div key={field.label} className="p-2.5 bg-[#FAF7F2] border border-[#E6DDD0] rounded-lg">
                  <p className="text-[#574E46] mb-1.5">{field.label}</p>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => field.setter(n)}
                        className="p-0.5 cursor-pointer"
                        aria-label={`Set ${field.label} to ${n} stars`}
                      >
                        <Star
                          className={`w-4 h-4 ${n <= field.value ? 'fill-[#C27832] text-[#C27832]' : 'text-[#CFC5B8]'}`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <textarea
              required
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell us about your dishes, service, and dining atmosphere..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
            />

            {submitMsg && <p className="text-xs text-[#1E7E34] font-medium">{submitMsg}</p>}
            {submitErr && <p className="text-xs text-[#B91C1C] font-medium">{submitErr}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-[#1A1714] text-[#FAF7F2] text-sm font-medium rounded-lg hover:bg-[#9A5B1F] transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Publishing...' : 'Submit Feedback'}
            </button>
          </form>
        </div>

        {/* Genuine Review Feed */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">
            Recent Guest Reviews ({data.total})
          </h2>

          {loading ? (
            <div className="p-8 bg-white border border-[#E5DDD0] rounded-xl text-sm text-[#6F655B]">
              Loading reviews...
            </div>
          ) : data.reviews.length === 0 ? (
            <div className="p-10 bg-white border border-[#E5DDD0] rounded-xl text-center space-y-2">
              <MessageSquare className="w-8 h-8 mx-auto text-[#C27832]" />
              <h3 className="font-serif text-2xl text-[#1A1714]">Be the First to Review Directly</h3>
              <p className="text-sm text-[#6F655B] max-w-md mx-auto">
                No direct platform reviews have been submitted yet. Place an order or use the form on the left to share
                your genuine dining experience at Venkatgiri Restaurant.
              </p>
            </div>
          ) : (
            data.reviews.map((rev) => (
              <article key={rev.id} className="p-6 bg-white border border-[#E5DDD0] rounded-xl space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-base text-[#1A1714]">{rev.customerName}</h3>
                      {rev.isVerifiedOrder && (
                        <span className="inline-flex items-center gap-1 text-xs text-[#1E7E34] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verified Order</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#7D7267] mt-0.5 tabular-nums">
                      {formatIndianDateTime(rev.createdAt)} · Food {rev.foodRating}/5 · Service {rev.serviceRating}/5 ·
                      Cleanliness {rev.cleanlinessRating}/5
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#9A5B1F] tabular-nums">
                    {rev.rating}.0 ★
                  </span>
                </div>

                <p className="text-sm text-[#3E3730] leading-relaxed">{rev.comment}</p>

                {rev.ownerReply && (
                  <div className="p-4 bg-[#F6EFE4] rounded-lg text-xs text-[#4A3F35] space-y-1">
                    <p className="font-semibold text-[#1A1714]">Response from Venkatgiri Restaurant</p>
                    <p className="leading-relaxed">{rev.ownerReply}</p>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
