import { useEffect, useState } from 'react';
import { Check, Copy, Download, ShieldCheck, X } from 'lucide-react';
import type { PackSkin } from '../data/art';
import type { GachaCardSpec } from '../data/config';
import { generateTrophyPoster, pickFeaturedCard, type GeneratedPoster } from '../utils/sharePoster';
import { detectHostRuntime } from '../utils/h5Bridge';

interface SharePosterModalProps {
  brand: string;
  skin: PackSkin;
  cards: GachaCardSpec[];
  coinsEarned: number;
  caughtCount: number;
  receiptId: string | null;
  serverVerified: boolean;
  onClose: () => void;
}

export function SharePosterModal({
  brand,
  skin,
  cards,
  coinsEarned,
  caughtCount,
  receiptId,
  serverVerified,
  onClose,
}: SharePosterModalProps) {
  const [poster, setPoster] = useState<GeneratedPoster | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const featured = pickFeaturedCard(cards);
  const runtime = detectHostRuntime();
  const isInAppWebView = runtime === 'wechat' || runtime === 'douyin';

  useEffect(() => {
    let cancelled = false;
    setPoster(null);
    setError(null);
    generateTrophyPoster({
      brand,
      skin,
      cards,
      coinsEarned,
      caughtCount,
      receiptId,
      serverVerified,
    })
      .then((res) => {
        if (!cancelled) setPoster(res);
      })
      .catch(() => {
        if (!cancelled) setError('Could not render poster image.');
      });
    return () => {
      cancelled = true;
    };
  }, [brand, skin, cards, coinsEarned, caughtCount, receiptId, serverVerified]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleDownload = () => {
    if (!poster) return;
    const link = document.createElement('a');
    link.href = poster.dataUrl;
    link.download = `holo-pull-${featured.no}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyLink = async () => {
    if (!poster) return;
    try {
      await navigator.clipboard.writeText(poster.shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be restricted in some embedded WebViews
    }
  };

  return (
    <div
      className="poster-backdrop"
      id="poster-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="poster-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="poster-sheet">
        <div className="poster-head">
          <div className="poster-head-left">
            <h2 id="poster-title" className="poster-title">
              Trophy Share Poster
            </h2>
            {serverVerified && receiptId && (
              <span className="poster-verified tabular-nums">
                <ShieldCheck size={13} strokeWidth={2.3} aria-hidden="true" />
                <span>Verified #{receiptId}</span>
              </span>
            )}
          </div>
          <button
            type="button"
            className="album-close"
            id="poster-close"
            aria-label="Close share poster"
            onClick={onClose}
          >
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="poster-body">
          {error ? (
            <p className="poster-status">{error}</p>
          ) : poster ? (
            <img
              src={poster.dataUrl}
              alt={`${featured.name} collectible share poster with QR code`}
              className="poster-img"
              id="poster-preview-img"
            />
          ) : (
            <div className="poster-loading">Rendering collectible poster...</div>
          )}
        </div>

        <div className="poster-foot">
          <span className="poster-hint">
            {isInAppWebView
              ? 'Long-press the poster image above to save or share in WeChat / Douyin'
              : 'Save PNG or long-press on mobile · QR links directly to this machine'}
          </span>
          <div className="poster-actions">
            <button
              type="button"
              className="exchange-btn"
              id="poster-copy-btn"
              disabled={!poster}
              onClick={handleCopyLink}
            >
              {copied ? (
                <>
                  <Check size={14} strokeWidth={2.3} aria-hidden="true" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy size={14} strokeWidth={2.1} aria-hidden="true" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
            <button
              type="button"
              className="exchange-btn primary"
              id="poster-save-btn"
              disabled={!poster}
              onClick={handleDownload}
            >
              <Download size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Save PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
