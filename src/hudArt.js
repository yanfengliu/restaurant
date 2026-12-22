// Hand-painted enamel signs. Paths are drawn on a 48-unit grid at a
// consistent scale so the same silhouettes read on compact and wide desks.
const signs = {
  corner: `
    <circle fill="#1b5650" stroke="#f9cb76" cx="24" cy="24" r="22"/>
    <path d="M9 28a15 15 0 0 1 30 0" fill="#f6b652" stroke="none"/>
    <path d="M24 6v3M15 9l2 3M33 9l-2 3M8 16l3 1M40 16l-3 1" stroke="#ffe8aa"/>
    <path d="M9 26h30v9l-5 4H14l-5-4Z" fill="#fff1c9" stroke="#fff1c9"/>
    <path d="M13 27h10v8H13zM26 27h8v12h-8z" fill="#12615c"/>
    <path d="M18 29v6M11 37h12" fill="none" stroke="#ffd388"/>
    <path d="M6 24l7-7h22l7 7v2c0 4-6 5-7 1-1 4-6 4-7 0-1 4-7 4-8 0-1 4-6 4-7 0-1 4-7 3-7-1z" fill="#f5744d"/>
    <path d="M13 24l4-6h4l-1 6v2c-1 4-6 4-7 0zM28 24l-1-6h4l4 6v2c-1 4-6 4-7 0z" fill="#fff6cc" stroke="none"/>
    <path d="M6 24h36" opacity=".45"/>`,
  build: `
    <path d="M7 12h25l8 6v23H7c-4 0-4-7 0-7Z" fill="#61b4cd"/>
    <path d="M5 37h32M11 17h14v7h8v7H11zM17 17v14" fill="none" stroke="#d5efdf"/>
    <path d="M5 37c1-3 5-3 7-2V11c-2-3-8-1-7 2z" fill="#b2e5e5"/>
    <g transform="rotate(36 27 21)"><rect x="24" y="7" width="7" height="34" rx="3" fill="#d87936"/>
    <path d="M26 19v18" stroke="#ffd775"/><path d="M14 13V6h6v2h3V6h8q8 0 11 8l-9-2-2 5h-8v-5h-3v1Z" fill="#ddd9c6"/>
    <path d="M25 8h6l6 1" stroke="#fff9eb"/></g>`,
  menu: `
    <path d="M4 11h40v29H28q-4 4-8 0H4Z" fill="#e56845"/>
    <path d="M6 8q9-3 18 3 9-6 18-3v28q-9-3-18 2-9-5-18-2Z" fill="#fff4d5"/>
    <path d="M24 11v27M10 26h10M10 30h6M28 17h10M28 21h7M28 25h10" stroke="#bf8a63"/>
    <path d="M10 21c0-9 10-9 10 0z" fill="#ed9e47"/><path d="M15 14v1M9 21h12"/>
    <path d="M33 30h5v11l-2.5-2-2.5 2z" fill="#e56845" stroke="none"/>`,
  ingredients: `
    <path d="M19 24Q3 25 8 11q0-5 6-3 4-6 9-1 5-1 6 4 5-9 11-5-2 4-6 8 9-6 10-1l-9 10z" fill="#79b75d"/>
    <path d="M18 24l-4-11M22 21l-1-6" stroke="#d1db79"/>
    <path d="M23 26q3-15 12-12 7 3-8 16" fill="#ff9c34"/>
    <circle cx="14" cy="23" r="9" fill="#f25e41"/>
    <path d="M10 17l5-2 2-4 1 4 5 1-5 1-3 3-1-3z" fill="#418f51" stroke="none"/>
    <path d="M8 23l2-3" stroke="#ffb289"/>
    <path d="M6 26h36l-4 14H10Z" fill="#d98b46"/>
    <rect x="4" y="24" width="40" height="5" fill="#ffd07a" rx="1.5"/>
    <path d="M9 34h30M15 30l1 9M33 30l-1 9M24 30v9" stroke="#8e5029"/>`,
  tableware: `
    ${[30, 24, 18].map(y => `<g transform="translate(0 ${y})">
    <path d="M4 0a20 7 0 0 0 40 0l-7 8q-13 6-26 0z" fill="#83cbbe"/>
    <ellipse cx="24" cy="0" rx="20" ry="8" fill="#fef5dd"/></g>`).join('')}
    <ellipse cx="24" cy="18" rx="15.5" ry="5.6" fill="#fff9e8" stroke="#30827c"/>
    <ellipse cx="24" cy="18" rx="10" ry="3.5" fill="#e8d8ba" stroke="none"/>
    <path d="M36 5v9M32 9h8M27 4v5M24 6h6" stroke="#ffd885"/>`,
  staff: `
    <path d="M6 42l2-9 11-5h10l11 5 2 9" fill="#fff3cf"/>
    <path d="M15 30l2 9h14l2-9 4 2-1 11H12l-1-11z" fill="#e46844"/>
    <rect x="19" y="24" width="10" height="9" rx="3" fill="#bf7142"/>
    <path d="M13 17q-6 1 0 7Q24 38 35 24q6-6 0-7v-7H13Z" fill="#f2ac69"/>
    <path d="M12 21v-9h24v9l-5-6q-6 3-13 0z" fill="#723e26"/>
    <path d="M13 16v-3C2 11 7 1 17 5c2-5 12-5 14 0 10-4 15 6 4 8v3Z" fill="#fff8dd"/>
    <path d="M14 12h20M17 7v4M30 7v4" stroke="#e3cca3"/>
    <path d="M19 20v1M29 20v1M21 25q3 2 6 0" fill="none" stroke-width="2"/>`,
  finance: `
    <g transform="rotate(-10 16 22)"><rect x="6" y="6" width="28" height="32" rx="3" fill="#6ca668"/>
    <path d="M11 6v32M17 12h12v6H17Z" fill="#fff3ca"/></g>
    ${[[31,34],[31,28],[31,22],[31,16],[17,37],[17,31]].map(([x,y]) => `<g transform="translate(${x} ${y})">
    <path d="M-11 0v4c0 6 22 6 22 0V0Z" fill="#da8634"/>
    <ellipse cx="0" cy="0" rx="11" ry="4" fill="#ffda65"/>
    <path d="M-6 0q6-3 12 0" fill="none" stroke="#fffaac"/></g>`).join('')}`,
  goals: `
    <path d="M14 42V8" stroke="#eaa254" stroke-width="4"/>
    <circle cx="14" cy="6" r="3.5" fill="#ffe18d"/>
    <path d="M16 8c9-10 18 6 27-1l-5 10 5 9c-10 8-19-9-27 0z" fill="#ee6748"/>
    <path d="M8 42h13" stroke="#fdc865" stroke-width="4"/>
    <path d="M27 8l2 5 6 1-4 4 1 5-5-3-5 2 1-6-4-4 6 1z" fill="#ffe38a" stroke="none"/>`,
};

export function sign(name) {
  return `<svg class="sign sign-${name}" viewBox="0 0 48 48" stroke="#243d36" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.45" aria-hidden="true">${signs[name]}</svg>`;
}
