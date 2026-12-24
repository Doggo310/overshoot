import { useRef, useState } from 'react';
import { ambiform } from './overshoot/ambiform';
import { slitscan } from './overshoot/slitscan';
import { Overshoot } from './overshoot/react';

/** 兩件複製過來的作品，加上複製過來的 React 元件。這裡沒有任何東西依賴 Overshoot 的儲存庫。 */
export function App() {
  const [front, setFront] = useState('LESS');
  const [side, setSide] = useState('MORE');
  const [time, setTime] = useState(2.4);
  const [length, setLength] = useState(8);
  const block = useRef<ReturnType<typeof ambiform>>(null);

  return (
    <main>
      <section>
        {/* 選項就是屬性。打字時原地更新，不會重新掛載。 */}
        <Overshoot of={ambiform} ref={block} front={front} side={side} zoom={0.9} className="stage" />
        <form onSubmit={(e) => { e.preventDefault(); block.current?.replay(); }}>
          <label>正面 <input value={front} maxLength={5} onChange={(e) => setFront(e.target.value)} /></label>
          <label>側面 <input value={side} maxLength={5} onChange={(e) => setSide(e.target.value)} /></label>
          <button>重播</button>
        </form>
      </section>
      <section>
        {/* time 把時間交給別人決定：這裡是滑桿，也可以是捲動位置或影片的影格。 */}
        <Overshoot of={slitscan} time={time} front="LATER" back="NOW" exit className="stage" onReady={(p) => setLength(p.duration)} />
        <form>
          <label className="wide">{time.toFixed(2)} 秒 <input type="range" min={0} max={length} step={0.01} value={time} onChange={(e) => setTime(+e.target.value)} /></label>
        </form>
      </section>
    </main>
  );
}
