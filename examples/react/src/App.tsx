import { useRef, useState } from 'react';
import { ambiform } from './overshoot/ambiform';
import { slitscan } from './overshoot/slitscan';
import { Overshoot } from './overshoot/react';

/** Two copied pieces and the copied wrapper. Nothing here knows about the Overshoot repository. */
export function App() {
  const [front, setFront] = useState('光陰');
  const [side, setSide] = useState('似箭');
  const [time, setTime] = useState(2.4);
  const [length, setLength] = useState(8);
  const block = useRef<ReturnType<typeof ambiform>>(null);

  return (
    <main>
      <section>
        {/* Options are props. Typing changes them in place; the piece is not mounted again. */}
        <Overshoot of={ambiform} ref={block} front={front} side={side} soft={0.5} className="stage" />
        <form onSubmit={(e) => { e.preventDefault(); block.current?.replay(); }}>
          <label>正面 <input value={front} maxLength={5} onChange={(e) => setFront(e.target.value)} /></label>
          <label>側面 <input value={side} maxLength={5} onChange={(e) => setSide(e.target.value)} /></label>
          <button>重播</button>
        </form>
      </section>
      <section>
        {/* `time` puts something else in charge: a slider here, a scroll position or a video frame elsewhere. */}
        <Overshoot of={slitscan} time={time} front="昨天" back="今天" exit className="stage" onReady={(p) => setLength(p.duration)} />
        <form>
          <label className="wide">{time.toFixed(2)} 秒 <input type="range" min={0} max={length} step={0.01} value={time} onChange={(e) => setTime(+e.target.value)} /></label>
        </form>
      </section>
    </main>
  );
}
