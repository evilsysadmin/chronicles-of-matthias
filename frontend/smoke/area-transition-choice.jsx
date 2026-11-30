// CI-only fixture mounts the REAL threshold modal, no mocked keyboard widget.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ChroniclesAreaTransitionDialog from '../src/components/ChroniclesAreaTransitionDialog.jsx';
import { createChroniclesState, chroniclesReduce } from '../src/chroniclesOfMatthias.js';
import { chroniclesAreaTransitionIntent } from '../src/chronicles/chroniclesAreaTransitionIntent.js';
import { chroniclesArriveOnTransition } from '../src/chronicles/chroniclesArrival.js';

// Use actual authored thresholds and production reducer, not a mock heading.
// Only the initial approach is positioned by the fixture.
function RoundTrip() {
  const [state, setState] = useState(() => ({
    ...createChroniclesState('swordhaven-first-book'), x: 9, y: 2, direction: 0,
  }));
  const [travel, setTravel] = useState(null);
  const move = (type) => {
    const intent = chroniclesAreaTransitionIntent(state, type);
    setState(chroniclesReduce(state, { type, deferAreaTransition: Boolean(intent) }));
    if (intent) setTravel(intent);
  };
  const accept = () => {
    setState(chroniclesArriveOnTransition(state, chroniclesReduce(state, {
      type: 'cross-area-threshold', exitId: travel.exitId,
    })));
    setTravel(null);
  };
  return <section data-travel-roundtrip data-map={state.mapId}
    data-cell={state.x + ',' + state.y} data-direction={state.direction}>
    <button type="button" data-roundtrip-forward onClick={() => move('forward')}>Avanzar</button>
    <button type="button" data-roundtrip-backward onClick={() => move('backward')}>Retroceder</button>
    {travel && <ChroniclesAreaTransitionDialog question={travel.question}
      onAccept={accept} onCancel={() => setTravel(null)} />}
  </section>;
}


function Fixture() {
  const [open, setOpen] = useState(true);
  const [decision, setDecision] = useState('none');
  const [leaked, setLeaked] = useState(0);
  useEffect(() => {
    const onKeyDown = (event) => {
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape','s','S','a','A'].includes(event.key)) {
        setLeaked((count) => count + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return <>
    <button data-travel-reopen type="button" onClick={() => { setOpen(true); setDecision('none'); }}>
      Volver a abrir la decisión
    </button>
    <output data-travel-decision>{decision}</output>
    <output data-travel-leaked>{leaked}</output>
    <RoundTrip />
    {open && <ChroniclesAreaTransitionDialog question="¿Viajar al siguiente territorio?"
      onAccept={() => { setDecision('yes'); setOpen(false); }}
      onCancel={() => { setDecision('no'); setOpen(false); }} />}
  </>;
}

createRoot(document.getElementById('root')).render(<Fixture />);
