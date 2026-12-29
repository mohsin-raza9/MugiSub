'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { ChevronRight, Clock3, ExternalLink, Globe2, LogOut, Pause, Play, RotateCcw, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import styles from './AnimeCharacterPuzzleChallenge.module.css';
import { EMPTY_TILE, GRID_SIZE, SOLVED_TILES, canMove, isSolved, moveTile as slideTile, shuffleTiles, tilePosition } from './animeArenaGrid';

type Phase = 'quiz' | 'challenge' | 'playing' | 'paused' | 'won';

function FilledGamepad({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
    <path fillRule="evenodd" clipRule="evenodd" d="M7 6h10c2.5 0 4.3 1.8 4.6 4.3l.7 6.1c.3 2.6-2.6 4.2-4.6 2.7L15 17H9l-2.7 2.1c-2 1.5-4.9-.1-4.6-2.7l.7-6.1C2.7 7.8 4.5 6 7 6Zm.2 3.1h1.5v1.5h1.5v1.5H8.7v1.5H7.2v-1.5H5.7v-1.5h1.5V9.1Zm9.1 1.7a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm2.1 2.3a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />
  </svg>;
}

function FilledLightning({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
    <path d="M13.5 1.5 4.6 13h6.3l-.4 9.5L20 10.4h-6.3l-.2-8.9Z" />
  </svg>;
}

function OutlineGamepad({ size = 17 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 7h10a4 4 0 0 1 3.96 3.43l.65 4.55a2.5 2.5 0 0 1-4.02 2.3L15 15H9l-2.59 2.28a2.5 2.5 0 0 1-4.02-2.3l.65-4.55A4 4 0 0 1 7 7Z" />
    <path d="M7 10v4m-2-2h4m7-1h.01M18 13h.01" />
  </svg>;
}

type QuizCharacter = {
  id: string;
  name: string;
  series: string;
  rank: 'A' | 'S';
  durationSec: number;
  dialogue: string;
  perkLabel: string;
  artwork: string;
};

const characters: readonly QuizCharacter[] = [
  { id: 'luffy', name: 'Monkey D. Luffy', series: 'One Piece', rank: 'S', durationSec: 180, dialogue: 'Every adventure starts with a choice.', perkLabel: '+1 hint', artwork: '/puzzles/luffy-arena.webp' },
  { id: 'naruto', name: 'Naruto Uzumaki', series: 'Naruto Shippuden', rank: 'A', durationSec: 180, dialogue: 'A little determination goes a long way.', perkLabel: '+2 moves', artwork: '/puzzles/naruto-arena.webp' },
  { id: 'tanjiro', name: 'Tanjiro Kamado', series: 'Demon Slayer', rank: 'A', durationSec: 150, dialogue: 'Take a breath. Find your next move.', perkLabel: 'Timer bonus', artwork: '/puzzles/tanjiro-arena.webp' },
  { id: 'itachi', name: 'Itachi Uchiha', series: 'Naruto', rank: 'S', durationSec: 210, dialogue: 'Look closely. The pattern holds the answer.', perkLabel: '+1 hint', artwork: '/puzzles/itachi-arena.webp' },
  { id: 'gojo', name: 'Satoru Gojo', series: 'Jujutsu Kaisen', rank: 'S', durationSec: 210, dialogue: 'Ready to see what comes next?', perkLabel: '+2 moves', artwork: '/puzzles/gojo-arena.webp' },
  { id: 'zoro', name: 'Roronoa Zoro', series: 'One Piece', rank: 'A', durationSec: 150, dialogue: 'Keep your eye on the next move.', perkLabel: 'Timer bonus', artwork: '/puzzles/zoro-arena.webp' },
];

function CompositeArtwork() {
  const [imageFailed, setImageFailed] = useState(false);

  return <div className={styles.artwork}>
    {imageFailed ? <div className={styles.artworkFallback} role="img" aria-label="Anime character artwork unavailable">Artwork temporarily unavailable</div> : <Image
      src="/puzzles/anime-quiz-collage.png"
      alt="Anime character collage featuring Luffy, Naruto, Tanjiro, Itachi, Gojo and Zoro"
      fill
      sizes="(max-width: 700px) 100vw, 55vw"
      priority
      onError={() => setImageFailed(true)}
    />}
  </div>;
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

function suggestedTile(tiles: readonly number[]) {
  const distance = (board: readonly number[]) => board.reduce((total, tile, index) => tile === EMPTY_TILE ? total : total
    + Math.abs(Math.floor(index / GRID_SIZE) - Math.floor(tile / GRID_SIZE))
    + Math.abs(index % GRID_SIZE - tile % GRID_SIZE), 0);
  return tiles.map((_, index) => index).filter((index) => canMove(tiles, index))
    .reduce((best, index) => distance(slideTile(tiles, index)!) < distance(slideTile(tiles, best)!) ? index : best);
}

export default function AnimeCharacterPuzzleChallenge({ gamesHubUrl }: { gamesHubUrl?: string }) {
  const [phase, setPhase] = useState<Phase>('quiz');
  const [selectedCharacter, setSelectedCharacter] = useState<QuizCharacter | null>(null);
  const [tiles, setTiles] = useState(SOLVED_TILES);
  const [moves, setMoves] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [round, setRound] = useState(0);
  const [currentRivalId, setCurrentRivalId] = useState<string | null>(null);
  const [artworkFailed, setArtworkFailed] = useState(false);
  const [hintsLeft, setHintsLeft] = useState(0);
  const [hintIndex, setHintIndex] = useState<number | null>(null);
  const showQuiz = phase === 'quiz' || !selectedCharacter;
  const resolvedGamesHubUrl = gamesHubUrl?.trim() || process.env.NEXT_PUBLIC_GAMES_HUB_URL?.trim() || '#';
  const rivals = characters.filter((character) => character.id !== selectedCharacter?.id);
  const rival = rivals.find((character) => character.id === currentRivalId) ?? rivals[0];
  const playing = phase === 'playing' || phase === 'paused';
  const totalSeconds = (selectedCharacter?.durationSec ?? 180) + (selectedCharacter?.perkLabel === 'Timer bonus' ? 30 : 0);
  const score = Math.max(0, secondsLeft * 10 - moves * 15);

  useEffect(() => {
    if (phase !== 'playing') return;
    const timerId = window.setInterval(() => {
      if (secondsLeft <= 1) {
        setSecondsLeft(0);
        setPhase('paused');
      } else setSecondsLeft(secondsLeft - 1);
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [phase, secondsLeft]);

  const selectCharacter = (character: QuizCharacter) => {
    setSelectedCharacter(character);
    setArtworkFailed(false);
    setPhase('challenge');
  };

  const startPuzzle = () => {
    const duration = selectedCharacter?.durationSec ?? 180;
    setCurrentRivalId(rivals[round % rivals.length].id);
    setSecondsLeft(duration + (selectedCharacter?.perkLabel === 'Timer bonus' ? 30 : 0));
    setTiles(shuffleTiles(round + 1));
    setMoves(0);
    setHintsLeft(selectedCharacter?.perkLabel === '+1 hint' ? 2 : 1);
    setHintIndex(null);
    setRound((current) => current + 1);
    setPhase('playing');
  };

  const moveTile = (index: number) => {
    if (phase !== 'playing') return;
    const next = slideTile(tiles, index);
    if (!next) return;
    setTiles(next);
    setMoves((count) => count + 1);
    setHintIndex(null);
    if (isSolved(next)) setPhase('won');
  };

  const restartPuzzle = () => {
    const duration = selectedCharacter?.durationSec ?? 180;
    setSecondsLeft(duration + (selectedCharacter?.perkLabel === 'Timer bonus' ? 30 : 0));
    setTiles(shuffleTiles(round + 2));
    setMoves(0);
    setHintsLeft(selectedCharacter?.perkLabel === '+1 hint' ? 2 : 1);
    setHintIndex(null);
    setRound((current) => current + 1);
    setPhase('playing');
  };

  const exitGame = () => {
    setPhase('quiz');
    setSecondsLeft(0);
    setTiles(SOLVED_TILES);
    setMoves(0);
    setHintIndex(null);
  };

  const showHint = () => {
    if (phase !== 'playing' || hintsLeft <= 0 || secondsLeft <= 0 || hintIndex !== null) return;
    setHintIndex(suggestedTile(tiles));
    setHintsLeft((count) => Math.max(0, count - 1));
  };

  return <section className={styles.section} aria-labelledby="anime-game-title" data-game-stage={showQuiz ? 'quiz' : phase}>
    {playing && selectedCharacter ? <div className={styles.arenaBar} aria-label="Puzzle arena controls">
      <div className={styles.arenaTitle}><span className={styles.arenaEyebrow}><FilledGamepad size={15} /> PUZZLE ARENA · LIVE MATCH</span><h2 id="anime-game-title">{selectedCharacter.name} Challenge</h2></div>
      <div className={styles.arenaStats}>
        <span className={styles.arenaPill}><ShieldCheck size={15} aria-hidden="true" /> Hero: {selectedCharacter.name}</span>
        <span className={styles.arenaPill}>AI rival: {rival.name}</span>
        <span className={styles.arenaPill} role="timer" aria-label={`${secondsLeft} seconds remaining`}><Clock3 size={15} aria-hidden="true" /> {formatTime(secondsLeft)} / {formatTime(totalSeconds)}</span>
        <span className={styles.arenaPill}><Sparkles size={15} aria-hidden="true" /> Score: {score.toLocaleString()}</span>
        <span className={styles.arenaPill}>Moves: {moves}</span>
        <span className={styles.arenaPill}><FilledLightning size={15} /> Perk: {selectedCharacter.perkLabel}{selectedCharacter.perkLabel === 'Timer bonus' ? ' (+30 sec)' : ''}</span>
      </div>
      <div className={styles.arenaControls}>
        <button type="button" className={styles.arenaControl} onClick={showHint} disabled={phase !== 'playing' || hintsLeft <= 0 || secondsLeft === 0 || hintIndex !== null} aria-label={`Hint, ${hintsLeft} left`}><Sparkles size={16} aria-hidden="true" /> Hint ({hintsLeft})</button>
        <button type="button" className={styles.arenaControl} onClick={() => setPhase((current) => current === 'paused' ? 'playing' : 'paused')} disabled={secondsLeft === 0}>{phase === 'paused' && secondsLeft > 0 ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}{phase === 'paused' && secondsLeft > 0 ? 'Resume' : 'Pause'}</button>
        <button type="button" className={styles.arenaControl} onClick={restartPuzzle}><RotateCcw size={16} aria-hidden="true" /> Restart</button>
        <button type="button" className={styles.arenaExit} onClick={exitGame}><LogOut size={16} aria-hidden="true" /> Exit Game</button>
      </div>
    </div> : <header className={styles.header}>
      <span className={styles.eyebrow}>{showQuiz ? <OutlineGamepad /> : <FilledGamepad size={17} />} {showQuiz ? 'ANIME BREAK' : phase === 'won' ? 'CHALLENGE COMPLETE' : 'CHALLENGE UNLOCKED'}</span>
      <h2 id="anime-game-title">{showQuiz ? 'Who is your favourite anime character?' : phase === 'won' ? 'Challenge complete.' : 'Challenge received.'}</h2>
      <p>{showQuiz ? 'Choose your hero to unlock their challenge.' : phase === 'won' ? `${selectedCharacter?.name} solved the puzzle.` : `${selectedCharacter?.name} is ready for the next round.`}</p>
    </header>}

    <div className={styles.layout}>
      {showQuiz && <CompositeArtwork />}

      {showQuiz ? <div className={styles.options} role="group" aria-label="Choose your favourite anime character">
        {characters.map((character) => <button
          key={character.id}
          type="button"
          className={styles.option}
          aria-pressed={selectedCharacter?.id === character.id}
          onClick={() => selectCharacter(character)}
        >
          <span><strong>{character.name}</strong><small>{character.series}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>)}
      </div> : selectedCharacter && phase === 'challenge' ? <div className={`${styles.premiumCard} ${styles.challengePremium}`}>
        <div className={styles.frameCorner} aria-hidden="true">✦</div>
        <div className={styles.premiumArtwork} style={{ backgroundImage: `linear-gradient(180deg, #2b223a88, transparent 35%, #2b223aaa), linear-gradient(135deg, #e8b85a35, transparent 60%), url('${selectedCharacter.id === 'luffy' ? '/puzzles/luffy-challenge-card.png' : selectedCharacter.artwork}')` }} role="img" aria-label={`${selectedCharacter.name} challenge artwork`}>
          <div className={styles.premiumBanner}><ShieldCheck size={18} aria-hidden="true" /> CHALLENGE RECEIVED • RANK {selectedCharacter.rank}</div>
          <span className={styles.artworkTag}>PARTY INVITE · ACTIVE LOBBY</span>
        </div>
        <div className={styles.premiumContent}>
          <p className={styles.premiumLabel}>YOUR HERO · {selectedCharacter.series}</p>
          <h3>{selectedCharacter.name}</h3>
          <blockquote>“{selectedCharacter.dialogue}”</blockquote>
          <div className={styles.premiumFacts}>
            <span><FilledGamepad size={16} /><small>MODE</small><strong>Relic Slide</strong></span>
            <span><Clock3 size={16} aria-hidden="true" /><small>TIME LIMIT</small><strong>{formatTime(selectedCharacter.durationSec)}</strong></span>
            <span><FilledLightning size={16} /><small>DIFFICULTY</small><strong>Rank {selectedCharacter.rank}</strong></span>
          </div>
          <p className={styles.premiumPerk}><Sparkles size={16} aria-hidden="true" /> STARTER PERK: {selectedCharacter.perkLabel}</p>
          <button type="button" className={styles.premiumPrimary} onClick={startPuzzle}><FilledGamepad size={18} /> ACCEPT CHALLENGE &amp; PLAY</button>
          <button type="button" className={styles.premiumSecondary} onClick={() => setPhase('quiz')}><RotateCcw size={16} aria-hidden="true" /> Change Hero</button>
        </div>
      </div> : selectedCharacter && phase === 'won' ? <div className={`${styles.premiumCard} ${styles.victoryPremium}`}>
        <div className={styles.frameCorner} aria-hidden="true">✦</div>
        <div className={styles.premiumArtwork} style={{ backgroundImage: `linear-gradient(180deg, #2b223a88, transparent 35%, #2b223aaa), linear-gradient(135deg, #e8b85a35, transparent 60%), url('${selectedCharacter.id === 'luffy' ? '/puzzles/luffy-victory-card.png' : selectedCharacter.artwork}')` }} role="img" aria-label={`${selectedCharacter.name} victory artwork`}>
          <div className={styles.premiumBanner}><Trophy size={19} aria-hidden="true" /> CHALLENGE COMPLETE • RANK {selectedCharacter.rank}</div>
          <span className={styles.artworkTag}>VICTORY!</span>
        </div>
        <div className={styles.premiumContent}>
          <h3>Victory!</h3>
          <div className={styles.victoryFacts}>
            <div><span>HERO</span><strong>{selectedCharacter.name}</strong></div>
            <div><span>DEFEATED RIVAL</span><strong>{rival.name}</strong></div>
            <div><span>COMPLETION TIME</span><strong>{formatTime(selectedCharacter.durationSec + (selectedCharacter.perkLabel === 'Timer bonus' ? 30 : 0) - secondsLeft)}</strong></div>
            <div><span>MOVES USED</span><strong>{moves}</strong></div>
            <div><span>RANK</span><strong>{selectedCharacter.rank}</strong></div>
            <div><span>STARTER PERK</span><strong>{selectedCharacter.perkLabel}{selectedCharacter.perkLabel === 'Timer bonus' ? ' (+30 sec)' : ''}</strong></div>
          </div>
          <button type="button" className={styles.premiumPrimary} onClick={startPuzzle}><RotateCcw size={18} aria-hidden="true" /> PLAY AGAIN</button>
          <a className={styles.premiumSecondary} href={resolvedGamesHubUrl}><Globe2 size={17} aria-hidden="true" /> VIEW MORE GAMES <ExternalLink size={14} aria-hidden="true" /></a>
        </div>
      </div> : selectedCharacter && <div className={styles.gameLayout}>
        <div className={styles.gameArtwork}>
          {artworkFailed ? <div className={styles.artworkFallback} role="img" aria-label={`${selectedCharacter.name} artwork unavailable`}>Artwork temporarily unavailable</div> : <Image src={selectedCharacter.artwork} alt={`${selectedCharacter.name} challenge portrait`} fill sizes="(max-width: 700px) 100vw, 50vw" unoptimized onError={() => setArtworkFailed(true)} />}
          <div className={styles.gameArtworkCaption}><ShieldCheck size={16} aria-hidden="true" /><span>{selectedCharacter.name} · Rank {selectedCharacter.rank}</span></div>
        </div>
        <div className={styles.gameCard}>
          <div className={styles.puzzleGrid} role="group" aria-label="4 by 4 sliding tile puzzle">
            {tiles.map((tile, index) => <button key={index} type="button" className={tile === EMPTY_TILE ? styles.emptyTile : `${styles.tile}${hintIndex === index ? ` ${styles.hintTile}` : ''}`} aria-label={tile === EMPTY_TILE ? 'Empty space' : `Tile ${tile + 1}, position ${index + 1}${hintIndex === index ? ', suggested move' : ''}`} disabled={phase !== 'playing' || tile === EMPTY_TILE} style={tile === EMPTY_TILE ? undefined : { backgroundImage: `url('${selectedCharacter.artwork}')`, backgroundPosition: tilePosition(tile) }} onClick={() => moveTile(index)} />)}
          </div>
          {phase === 'paused' && <p className={styles.gameStatus} role="status">{secondsLeft === 0 ? 'Time is up. Restart to try again.' : 'Paused. Resume when you are ready.'}</p>}
        </div>
      </div>}
    </div>
  </section>;
}
