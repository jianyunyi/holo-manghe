import { useEffect, useState } from 'react';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import { ART } from '../data/art';
import { cardIdOf, type AppConfig, type CollectionState } from '../data/config';

interface CollectionDrawerProps {
  config: AppConfig;
  collection: CollectionState;
  onClose: () => void;
  onReset: () => void;
}

export function CollectionDrawer({ config, collection, onClose, onReset }: CollectionDrawerProps) {
  const [confirmReset, setConfirmReset] = useState(false);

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

  const totalUnique = config.cards.length;
  const discoveredCount = config.cards.filter((c) => Boolean(collection.entries[cardIdOf(c)])).length;

  const { common, rare, ultra } = config.gacha.tierWeights;
  const totalW = Math.max(1, common + rare + ultra);
  const pctCommon = Math.round((common / totalW) * 100);
  const pctRare = Math.round((rare / totalW) * 100);
  const pctUltra = Math.max(1, 100 - pctCommon - pctRare);

  const pityMax = Math.max(1, config.gacha.pityUltraAfter);
  const pityCurr = Math.min(pityMax, collection.pityCounter);
  const pityRemaining = Math.max(1, pityMax - pityCurr);
  const pityPct = Math.min(100, Math.round((pityCurr / pityMax) * 100));

  return (
    <div
      className="album-backdrop"
      id="album-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="album-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="album-sheet">
        <div className="album-head">
          <div className="album-head-left">
            <h2 id="album-title" className="album-title">
              Collection Album
            </h2>
            <span className="album-progress tabular-nums" id="album-progress">
              {discoveredCount}/{totalUnique} Discovered
            </span>
          </div>
          <button
            type="button"
            className="album-close"
            id="album-close"
            aria-label="Close collection album"
            onClick={onClose}
          >
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="album-summary">
          <div className="album-stats">
            <div className="album-stat">
              <span className="album-stat-k">Boxes Opened</span>
              <strong className="album-stat-v tabular-nums">{collection.boxesOpened}</strong>
            </div>
            <div className="album-stat">
              <span className="album-stat-k">Total Pulls</span>
              <strong className="album-stat-v tabular-nums">{collection.totalPulls}</strong>
            </div>
            <div className="album-stat">
              <span className="album-stat-k">Drop Rates</span>
              <strong className="album-stat-v tabular-nums">
                ● {pctCommon}% · ◆ {pctRare}% · ★ {pctUltra}%
              </strong>
            </div>
          </div>

          <div className="album-pity">
            <div className="album-pity-row">
              <span className="album-pity-label">
                <Sparkles size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>Ultra Rare Pity</span>
              </span>
              <span className="album-pity-text tabular-nums" id="album-pity-text">
                {pityRemaining <= 1
                  ? 'Next box guaranteed ★ Ultra!'
                  : `${pityCurr}/${pityMax} · Guaranteed within ${pityRemaining} boxes`}
              </span>
            </div>
            <div className="album-pity-track" aria-hidden="true">
              <div className="album-pity-fill" style={{ width: `${pityPct}%` }} />
            </div>
          </div>
        </div>

        <div className="album-grid" role="list">
          {config.cards.map((card) => {
            const id = cardIdOf(card);
            const entry = collection.entries[id];
            const unlocked = Boolean(entry && entry.count > 0);
            const art = ART[card.key];

            return (
              <article
                key={id}
                role="listitem"
                className={`album-card ${card.tier} ${card.key}${unlocked ? ' unlocked' : ' locked'}`}
              >
                <div className="album-card-top">
                  <span className="album-card-no tabular-nums">No. {card.no}</span>
                  {unlocked ? (
                    <span className="album-card-count tabular-nums">×{entry.count}</span>
                  ) : (
                    <span className="album-card-lock">LOCKED</span>
                  )}
                </div>

                <div className="album-card-art">
                  <img
                    className="album-art-body"
                    src={art.body}
                    alt={unlocked ? card.name : 'Undiscovered character silhouette'}
                    draggable={false}
                  />
                  {unlocked &&
                    art.eyes.map((eye, idx) => (
                      <img
                        key={idx}
                        className="album-art-part"
                        src={eye[3]}
                        alt=""
                        draggable={false}
                        style={{ left: `${eye[0]}%`, top: `${eye[1]}%`, width: `${eye[2]}%` }}
                      />
                    ))}
                  {unlocked && (
                    <img
                      className="album-art-part"
                      src={art.mouth[3]}
                      alt=""
                      draggable={false}
                      style={{
                        left: `${art.mouth[0]}%`,
                        top: `${art.mouth[1]}%`,
                        width: `${art.mouth[2]}%`,
                      }}
                    />
                  )}
                </div>

                <div className="album-card-foot">
                  <b className="album-card-name">{unlocked ? card.name : '???'}</b>
                  <span className="album-card-meta">
                    {card.mark} {card.label} · {unlocked ? card.type : 'Undiscovered'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>

        <div className="album-foot">
          <span className="album-foot-note">
            Editable odds &amp; cards via <code>public/config.json</code> · Stored locally in browser
          </span>

          {collection.totalPulls > 0 && (
            <div className="album-reset-wrap">
              {confirmReset ? (
                <>
                  <button
                    type="button"
                    className="album-reset-confirm"
                    id="album-reset-confirm"
                    onClick={() => {
                      onReset();
                      setConfirmReset(false);
                    }}
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    className="album-reset-cancel"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="album-reset-btn"
                  id="album-reset-btn"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={13} strokeWidth={2.1} aria-hidden="true" />
                  <span>Reset Album</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
