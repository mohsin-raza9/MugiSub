'use client';

import { useEffect, useRef, useState } from 'react';
import type { AnimePuzzleType } from '@/lib/anime-character-challenge';
import {
  createCrestDeck,
  createSlideBoard,
  flipSeal,
  getCrestHint,
  getPipeHint,
  getSealHint,
  getSlideHint,
  initialPipeRotations,
  initialSealMask,
  isPipeConnected,
  isSlideSolved,
  pipeSolution,
  rotatePipeMask,
  slideRelic,
} from '@/lib/anime-puzzle-logic';
import styles from './AnimePuzzleBoards.module.css';

export interface PuzzleBoardProps {
  disabled: boolean;
  hintsLeft: number;
  movesLeft: number;
  seed: number;
  onMove: () => void;
  onUseHint: () => void;
  onSolved: () => void;
}

const crestSymbols = ['✦', '◆', '☾', '✿', '❖', '♠', '✺', '♜'];

function BoardHeading({ title, instruction, hintsLeft, disabled, onHint }: { title: string; instruction: string; hintsLeft: number; disabled: boolean; onHint: () => void }) {
  return <div className={styles.heading}>
    <div><h3>{title}</h3><p>{instruction}</p></div>
    <button type="button" onClick={onHint} disabled={disabled || hintsLeft === 0}>Hint · {hintsLeft}</button>
  </div>;
}

function SealGrid(props: PuzzleBoardProps) {
  const [mask, setMask] = useState(initialSealMask);
  const [hint, setHint] = useState<number | null>(null);
  const flip = (index: number) => {
    if (props.disabled) return;
    const next = flipSeal(mask, index);
    setMask(next);
    setHint(null);
    props.onMove();
    if (next === 0) props.onSolved();
  };
  return <div className={styles.game}>
    <BoardHeading title="Seal grid" instruction="Turn every glowing seal dark. Each move also flips its neighbours." hintsLeft={props.hintsLeft} disabled={props.disabled} onHint={() => { setHint(getSealHint(mask)); props.onUseHint(); }} />
    <div className={`${styles.grid} ${styles.gridFour}`} role="group" aria-label="Four by four seal grid">
      {Array.from({ length: 16 }, (_, index) => <button type="button" key={index} className={`${styles.sealTile} ${mask & (1 << index) ? styles.sealLit : ''} ${hint === index ? styles.hinted : ''}`} aria-label={`Row ${Math.floor(index / 4) + 1}, column ${index % 4 + 1}, ${mask & (1 << index) ? 'lit' : 'dark'}`} aria-pressed={Boolean(mask & (1 << index))} disabled={props.disabled} onClick={() => flip(index)}><span aria-hidden="true">✦</span></button>)}
    </div>
    <p className={styles.progress}>{mask.toString(2).replaceAll('0', '').length} glowing seals left</p>
  </div>;
}

function PipeConnect(props: PuzzleBoardProps) {
  const [rotations, setRotations] = useState<number[]>([...initialPipeRotations]);
  const [hint, setHint] = useState<number | null>(null);
  const rotate = (index: number) => {
    if (props.disabled) return;
    const next = [...rotations];
    next[index] = (next[index] + 1) % 4;
    setRotations(next);
    setHint(null);
    props.onMove();
    if (isPipeConnected(next)) props.onSolved();
  };
  return <div className={styles.game}>
    <BoardHeading title="Energy circuit" instruction="Rotate the tiles into one complete path from START to END." hintsLeft={props.hintsLeft} disabled={props.disabled} onHint={() => { setHint(getPipeHint(rotations)); props.onUseHint(); }} />
    <div className={`${styles.grid} ${styles.gridThree}`} role="group" aria-label="Three by three energy circuit">
      {rotations.map((rotation, index) => {
        const mask = rotatePipeMask(pipeSolution[index], rotation);
        return <button type="button" key={index} className={`${styles.pipeTile} ${hint === index ? styles.hinted : ''}`} aria-label={`Rotate circuit tile, row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}${index === 0 ? ', start' : index === 8 ? ', end' : ''}`} disabled={props.disabled} onClick={() => rotate(index)}>
          <span className={styles.pipeArt} aria-hidden="true"><i className={styles.pipeCore} />{mask & 1 ? <i className={styles.pipeNorth} /> : null}{mask & 2 ? <i className={styles.pipeEast} /> : null}{mask & 4 ? <i className={styles.pipeSouth} /> : null}{mask & 8 ? <i className={styles.pipeWest} /> : null}</span>
          {index === 0 && <small>START</small>}{index === 8 && <small>END</small>}
        </button>;
      })}
    </div>
  </div>;
}

function CrestMatch(props: PuzzleBoardProps) {
  const [deck] = useState(() => createCrestDeck(props.seed));
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [locked, setLocked] = useState(false);
  const [hintPair, setHintPair] = useState<[number, number] | null>(null);
  const mismatchTimer = useRef<number | null>(null);
  useEffect(() => () => { if (mismatchTimer.current !== null) window.clearTimeout(mismatchTimer.current); }, []);
  useEffect(() => {
    if (!hintPair) return;
    const timer = window.setTimeout(() => setHintPair(null), 1400);
    return () => window.clearTimeout(timer);
  }, [hintPair]);
  const reveal = (index: number) => {
    if (props.disabled || locked || open.includes(index) || matched.includes(index)) return;
    if (open.length === 0) { setOpen([index]); return; }
    const first = open[0];
    setOpen([first, index]);
    setHintPair(null);
    props.onMove();
    if (deck[first] === deck[index]) {
      const nextMatched = [...matched, first, index];
      setMatched(nextMatched);
      setOpen([]);
      if (nextMatched.length === deck.length) props.onSolved();
    } else {
      setLocked(true);
      mismatchTimer.current = window.setTimeout(() => { setOpen([]); setLocked(false); mismatchTimer.current = null; }, 850);
    }
  };
  return <div className={styles.game}>
    <BoardHeading title="Crest match" instruction="Reveal two cards at a time and find all eight matching pairs." hintsLeft={props.hintsLeft} disabled={props.disabled || locked || open.length > 0} onHint={() => { setHintPair(getCrestHint(deck, matched)); props.onUseHint(); }} />
    <div className={`${styles.grid} ${styles.gridFour}`} role="group" aria-label="Four by four crest memory cards">
      {deck.map((crest, index) => {
        const faceUp = open.includes(index) || matched.includes(index);
        return <button type="button" key={index} className={`${styles.crestTile} ${faceUp ? styles.crestOpen : ''} ${matched.includes(index) ? styles.crestMatched : ''} ${hintPair?.includes(index) ? styles.hinted : ''}`} aria-label={`Card row ${Math.floor(index / 4) + 1}, column ${index % 4 + 1}, ${faceUp ? `${crestSymbols[crest]} crest${matched.includes(index) ? ', matched' : ''}` : hintPair?.includes(index) ? 'hinted card' : 'face down'}`} aria-pressed={faceUp} disabled={props.disabled || locked || faceUp} onClick={() => reveal(index)}><span aria-hidden="true">{faceUp ? crestSymbols[crest] : '✧'}</span></button>;
      })}
    </div>
    <p className={styles.progress}>{matched.length / 2} of 8 pairs found</p>
  </div>;
}

function RelicSlide(props: PuzzleBoardProps) {
  const [board, setBoard] = useState(() => createSlideBoard(props.seed));
  const [hint, setHint] = useState<number | null>(null);
  const slide = (index: number) => {
    if (props.disabled) return;
    const next = slideRelic(board, index);
    if (!next) return;
    setBoard(next);
    setHint(null);
    props.onMove();
    if (isSlideSolved(next)) props.onSolved();
  };
  return <div className={styles.game}>
    <BoardHeading title="Relic slide" instruction="Slide adjacent relics into order from 1 to 8; leave the last space empty." hintsLeft={props.hintsLeft} disabled={props.disabled} onHint={() => { setHint(getSlideHint(board)); props.onUseHint(); }} />
    <div className={`${styles.grid} ${styles.gridThree}`} role="group" aria-label="Three by three sliding relic tiles">
      {board.map((value, index) => value === 0 ? <div key="empty" className={styles.slideEmpty} aria-label={`Empty space, row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}`} /> : <button type="button" key={value} className={`${styles.slideTile} ${hint === index ? styles.hinted : ''}`} aria-label={`Move relic ${value}, row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}`} disabled={props.disabled || !board.some((tile, blank) => tile === 0 && Math.abs(Math.floor(blank / 3) - Math.floor(index / 3)) + Math.abs(blank % 3 - index % 3) === 1)} onClick={() => slide(index)}>{value}</button>)}
    </div>
  </div>;
}

export default function AnimePuzzleBoard({ puzzleType, ...props }: PuzzleBoardProps & { puzzleType: AnimePuzzleType }) {
  if (puzzleType === 'seal-grid') return <SealGrid {...props} />;
  if (puzzleType === 'pipe-connect') return <PipeConnect {...props} />;
  if (puzzleType === 'crest-match') return <CrestMatch {...props} />;
  return <RelicSlide {...props} />;
}
