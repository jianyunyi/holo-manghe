import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Share2 } from 'lucide-react';
import type { PackSkin } from '../data/art';
import type { GachaCardSpec } from '../data/config';
import { createHoloEngine, type HoloController } from '../engine/holoEngine';
import { SharePosterModal } from './SharePosterModal';
import { pickFeaturedCard } from '../utils/sharePoster';
import { notifyMiniProgramShare } from '../utils/h5Bridge';

interface UnboxOverlayProps {
  brand: string;
  skin: PackSkin;
  cards: GachaCardSpec[];
  coinsEarned: number;
  caughtCount: number;
  receiptId: string | null;
  serverVerified: boolean;
  muted: boolean;
  onReturnToClaw: () => void;
}

export function UnboxOverlay({
  brand,
  skin,
  cards,
  coinsEarned,
  caughtCount,
  receiptId,
  serverVerified,
  muted,
  onReturnToClaw,
}: UnboxOverlayProps) {
  const [revealed, setRevealed] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);

  const engineRef = useRef<HoloController | null>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const packRef = useRef<HTMLDivElement>(null);
  const lidRef = useRef<HTMLDivElement>(null);
  const flapRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLButtonElement>(null);
  const groundRef = useRef<HTMLElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const raysRef = useRef<SVGSVGElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    setRevealed(false);
    setPosterOpen(false);
    if (
      !sceneRef.current ||
      !packRef.current ||
      !lidRef.current ||
      !flapRef.current ||
      !hitRef.current ||
      !groundRef.current ||
      !flowRef.current ||
      !raysRef.current ||
      !fxRef.current ||
      !againRef.current ||
      !liveRef.current
    ) {
      return;
    }

    const featured = pickFeaturedCard(cards);
    const controller = createHoloEngine(
      {
        scene: sceneRef.current,
        pack: packRef.current,
        lid: lidRef.current,
        flap: flapRef.current,
        hit: hitRef.current,
        ground: groundRef.current,
        flow: flowRef.current,
        rays: raysRef.current,
        fx: fxRef.current,
        again: againRef.current,
        live: liveRef.current,
      },
      muted,
      {
        initialSkin: skin,
        cards,
        onSpread: () => {
          setRevealed(true);
          notifyMiniProgramShare({
            title: `I pulled ${featured.name} (${featured.label}) in ${brand} Blind Box Claw!`,
            cardName: featured.name,
            rarity: featured.label,
            receiptId,
          });
        },
      }
    );

    engineRef.current = controller;

    return () => {
      controller.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skin, cards]);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted]);

  const cardCount = cards.length;
  const newCount = cards.filter((c) => c.isNew).length;
  const hasSecret = cards.some((c) => c.tier === 'secret');
  const hasUltra = cards.some((c) => c.tier === 'ultra');
  const hasHighlight = hasSecret || hasUltra;

  return (
    <div className="unbox-layer" role="dialog" aria-label={`Unbox ${skin[0]} blind box`}>
      <div className="unbox-topbar">
        <button
          type="button"
          className="back-claw-btn"
          id="back-to-claw"
          onClick={onReturnToClaw}
        >
          <ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />
          <span>Back to Claw Machine</span>
        </button>
        <span className="unbox-caption">
          Caught {skin[0]} blind box · {cardCount} cards
          {hasSecret ? ' · ✦✦ SSR Hidden!' : hasUltra ? ' · ★ Ultra Rare!' : ''}
          {newCount > 0 ? ` · ${newCount} NEW` : ''}
          {coinsEarned > 0 ? ` · +${coinsEarned} ✦ Coins` : ''}
          {serverVerified && receiptId ? ` · #${receiptId}` : ''}
        </span>
      </div>

      <main className="stage">
        <i className="ground" id="ground" ref={groundRef} />
        <div className="scene" id="scene" ref={sceneRef}>
          <div className="flow" id="flow" ref={flowRef} aria-hidden="true">
            <svg className="rays" id="rays" ref={raysRef} viewBox="0 0 100 76" />
          </div>
          <div className="pack" id="pack" ref={packRef}>
            <div className="cavity" aria-hidden="true" />

            <div className="lid" id="lid" ref={lidRef} aria-hidden="true">
              <div className="lid-outer">
                <span className="lid-mark">holo</span>
                <i className="lid-seal" />
              </div>
              <div className="lid-inner" />
            </div>

            <div className="side left" aria-hidden="true">
              <i className="side-stripe" />
              <span className="side-txt">HOLO · SERIES 01</span>
              <span className="side-dots">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="side right" aria-hidden="true">
              <i className="side-stripe" />
              <span className="side-txt">BLIND BOX · {cardCount} CARDS</span>
              <span className="side-dots">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="side bottom" aria-hidden="true" />

            <div className="skin front" aria-hidden="true">
              <span className="zip-band" />
              <i className="zip-notch l" />
              <i className="zip-notch r" />
              <span className="tag">Pull tab ⟶</span>
              <span className="lips">
                <i className="lip" />
              </span>
              <b className="mark">holo</b>
              <span className="series">{skin[0]}</span>
              <div className="box-frame" />
              <div className="orb" />
              <span className="foot l">Blind box</span>
              <span className="foot r">{cardCount} cards</span>
            </div>

            <div className="skin back" aria-hidden="true">
              <b className="mark sm">holo</b>
              <p className="blurb">
                {cardCount} collectible cards
                <br />
                SSR Hidden rare inside
              </p>
              <div className="odds">
                <span>● Common</span>
                <span>◆ Rare</span>
                <span>★ Ultra</span>
                <span>✦✦ SSR</span>
              </div>
              <i className="code" />
            </div>

            <div className="flap" id="flap" ref={flapRef} aria-hidden="true" />

            <button
              className="hit"
              id="hit"
              ref={hitRef}
              type="button"
              aria-label={`${skin[0]} blind box, ${cardCount} collectible cards inside. Drag across the pull tab to open, or press to unbox.`}
            />
          </div>
        </div>
        <canvas className="fx" id="fx" ref={fxRef} aria-hidden="true" />
      </main>

      <div className="unbox-bottom-actions">
        <button
          className="again"
          id="again"
          ref={againRef}
          type="button"
          hidden
          onClick={onReturnToClaw}
        >
          Back to Claw Machine
        </button>

        {revealed && (
          <button
            type="button"
            className={`share-poster-btn${hasHighlight ? ' highlight' : ''}`}
            id="share-poster-btn"
            onClick={() => setPosterOpen(true)}
          >
            <Share2 size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{hasSecret ? 'Share SSR Poster' : hasUltra ? 'Share Ultra Poster' : 'Share Poster'}</span>
          </button>
        )}
      </div>

      {posterOpen && (
        <SharePosterModal
          brand={brand}
          skin={skin}
          cards={cards}
          coinsEarned={coinsEarned}
          caughtCount={caughtCount}
          receiptId={receiptId}
          serverVerified={serverVerified}
          onClose={() => setPosterOpen(false)}
        />
      )}

      <p className="sr" id="live" ref={liveRef} aria-live="polite" />
    </div>
  );
}
