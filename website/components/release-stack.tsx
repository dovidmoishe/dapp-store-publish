export function ReleaseStack() {
  return (
    <svg aria-hidden viewBox="0 0 540 430" className="w-full">
      <defs>
        <pattern id="grid" width="80" height="44" patternUnits="userSpaceOnUse">
          <path d="M0 0 80 44M0 44 80 0" stroke="#ddd7f5" strokeWidth=".8" />
        </pattern>
        <radialGradient id="fade">
          <stop offset=".52" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="field"><rect width="540" height="430" fill="url(#fade)" /></mask>
        <linearGradient id="glass" x2="1" y2=".4">
          <stop stopColor="#f9faff" /><stop offset=".5" stopColor="#ded8ff" /><stop offset="1" stopColor="#fcfbff" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#bbb0ff" /><stop offset=".46" stopColor="#edeaff" /><stop offset=".54" stopColor="#a597ee" /><stop offset="1" stopColor="#dcd6ff" />
        </linearGradient>
        <linearGradient id="violet" x2=".7" y2="1">
          <stop stopColor="#b19bff" /><stop offset=".55" stopColor="#8454ff" /><stop offset="1" stopColor="#6127eb" />
        </linearGradient>
        <linearGradient id="rim">
          <stop stopColor="#5921cb" /><stop offset=".47" stopColor="#916aff" /><stop offset=".54" stopColor="#5020bb" /><stop offset="1" stopColor="#3e149f" />
        </linearGradient>
        <filter id="blur" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="12" /></filter>
        <path id="face" d="M-126 -10 -18 -70 Q0 -80 18 -70 L126 -10 Q144 0 126 10 L18 70 Q0 80 -18 70 L-126 10 Q-144 0 -126 -10Z" />
        <g id="plate">
          <path fill="var(--side)" d="M-135 0v17q0 5 9 10l108 60q18 10 36 0l108 -60q9 -5 9 -10V0Z" />
          <use href="#face" fill="var(--top)" stroke="#fff" strokeOpacity=".85" strokeWidth="1.5" />
          <use href="#face" transform="scale(.91)" fill="none" stroke="#fff" strokeOpacity=".42" />
          <path d="M69 49l22 -12" stroke="#39ffd0" strokeWidth="4" strokeLinecap="round" />
        </g>
      </defs>
      <g mask="url(#field)">
        <rect width="540" height="430" fill="url(#grid)" />
        <path d="M0 66 120 132V220L240 286M540 33 400 110V198L280 264M0 374 160 286M540 385 360 286" fill="none" stroke="#ab92ff" strokeWidth="2" />
      </g>
      {[[120,132],[400,110],[80,330],[440,330],[120,220],[400,198]].map(([x,y]) => (
        <circle key={x + '-' + y} cx={x} cy={y} r="5" fill="#8d69fa" stroke="white" strokeWidth="2" />
      ))}
      <g transform="translate(270 276)" style={{ '--side': 'url(#edge)', '--top': 'url(#glass)' } as React.CSSProperties}>
        {[0,-68,-136].map(offset => (
          <g key={offset} transform={`translate(0 ${offset})`} style={offset === -136 ? { '--side': 'url(#rim)', '--top': 'url(#violet)' } as React.CSSProperties : undefined}>
            <use href="#face" y="54" fill="#4e1cbc" opacity=".29" filter="url(#blur)" />
            <use href="#plate" />
          </g>
        ))}
        <path transform="translate(0 -136) scale(1 .66)" d="M0 29V-43M-34 -9 0 -43 34 -9M-52 19V34Q-52 47 -39 47H39Q52 47 52 34V19" fill="none" stroke="white" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
