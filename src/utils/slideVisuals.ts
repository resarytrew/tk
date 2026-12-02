import type { PresentationSlide, SlideBlockTarget, SlideImage } from '../types/lesson';

export interface SlideIllustrationPreset {
  id: string;
  title: string;
  category: string;
  caption: string;
  src: string;
}

function svgToDataUri(svg: string): string {
  const cleaned = svg.replace(/\s+/g, ' ').trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleaned)}`;
}

export const SLIDE_ILLUSTRATION_PRESETS: SlideIllustrationPreset[] = [
  {
    id: 'history_timeline',
    title: 'Эпоха реформ и хронология',
    category: 'История / Обществознание',
    caption: 'Ключевые вехи и векторы модернизации',
    src: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <defs>
          <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FEF3C7"/>
            <stop offset="100%" stop-color="#FDE68A"/>
          </linearGradient>
          <linearGradient id="card1" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="100%" stop-color="#FFFBEB"/>
          </linearGradient>
        </defs>
        <rect width="640" height="480" rx="24" fill="url(#bg1)"/>
        <circle cx="540" cy="90" r="110" fill="#F59E0B" opacity="0.14"/>
        <circle cx="95" cy="410" r="95" fill="#B45309" opacity="0.1"/>
        <rect x="48" y="48" width="544" height="384" rx="20" fill="url(#card1)" stroke="#F59E0B" stroke-opacity="0.35" stroke-width="2"/>
        <!-- Classical Columns & Arch Motif -->
        <path d="M120 190 L320 98 L520 190 Z" fill="#1E293B"/>
        <rect x="148" y="190" width="344" height="14" rx="4" fill="#D97706"/>
        <rect x="176" y="204" width="28" height="106" rx="4" fill="#334155"/>
        <rect x="256" y="204" width="28" height="106" rx="4" fill="#334155"/>
        <rect x="356" y="204" width="28" height="106" rx="4" fill="#334155"/>
        <rect x="436" y="204" width="28" height="106" rx="4" fill="#334155"/>
        <rect x="132" y="310" width="376" height="18" rx="6" fill="#0F172A"/>
        <!-- Chronology Axis -->
        <line x1="100" y1="378" x2="540" y2="378" stroke="#D97706" stroke-width="4" stroke-linecap="round"/>
        <circle cx="150" cy="378" r="10" fill="#FFFFFF" stroke="#D97706" stroke-width="4"/>
        <circle cx="265" cy="378" r="10" fill="#FFFFFF" stroke="#D97706" stroke-width="4"/>
        <circle cx="380" cy="378" r="10" fill="#FFFFFF" stroke="#D97706" stroke-width="4"/>
        <circle cx="490" cy="378" r="12" fill="#D97706"/>
        <text x="150" y="408" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#475569">1700</text>
        <text x="265" y="408" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#475569">1711</text>
        <text x="380" y="408" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#475569">1721</text>
        <text x="490" y="408" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#B45309">1725</text>
      </svg>
    `),
  },
  {
    id: 'fishbone_diagram',
    title: 'Схема «Фишбоун» (Анализ)',
    category: 'Критическое мышление',
    caption: 'Причины, факты и итоговый вывод урока',
    src: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <rect width="640" height="480" rx="24" fill="#F8FAFC"/>
        <rect x="32" y="32" width="576" height="416" rx="20" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
        <!-- Spine -->
        <line x1="110" y1="240" x2="500" y2="240" stroke="#0F172A" stroke-width="6" stroke-linecap="round"/>
        <!-- Head (Problem) -->
        <rect x="468" y="196" width="112" height="88" rx="16" fill="#F59E0B"/>
        <text x="524" y="236" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="800" fill="#0F172A">ВЫВОД</text>
        <text x="524" y="258" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="600" fill="#451A03">Итог урока</text>
        <!-- Tail (Question) -->
        <polygon points="56,192 126,240 56,288" fill="#1E293B"/>
        <text x="78" y="246" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="800" fill="#FBBF24">?</text>
        <!-- Top Bones (Reasons / Achievements) -->
        <line x1="210" y1="240" x2="165" y2="115" stroke="#0284C7" stroke-width="5" stroke-linecap="round"/>
        <line x1="320" y1="240" x2="275" y2="115" stroke="#0284C7" stroke-width="5" stroke-linecap="round"/>
        <line x1="430" y1="240" x2="385" y2="115" stroke="#0284C7" stroke-width="5" stroke-linecap="round"/>
        <rect x="115" y="78" width="110" height="36" rx="10" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/>
        <rect x="235" y="78" width="110" height="36" rx="10" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/>
        <rect x="355" y="78" width="110" height="36" rx="10" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/>
        <text x="170" y="101" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0369A1">Фактор 1</text>
        <text x="290" y="101" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0369A1">Фактор 2</text>
        <text x="410" y="101" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0369A1">Фактор 3</text>
        <!-- Bottom Bones (Evidence / Consequences) -->
        <line x1="210" y1="240" x2="165" y2="365" stroke="#D97706" stroke-width="5" stroke-linecap="round"/>
        <line x1="320" y1="240" x2="275" y2="365" stroke="#D97706" stroke-width="5" stroke-linecap="round"/>
        <line x1="430" y1="240" x2="385" y2="365" stroke="#D97706" stroke-width="5" stroke-linecap="round"/>
        <rect x="115" y="366" width="110" height="36" rx="10" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
        <rect x="235" y="366" width="110" height="36" rx="10" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
        <rect x="355" y="366" width="110" height="36" rx="10" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
        <text x="170" y="389" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#92400E">Факт / Цена</text>
        <text x="290" y="389" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#92400E">Факт / Цена</text>
        <text x="410" y="389" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#92400E">Факт / Цена</text>
      </svg>
    `),
  },
  {
    id: 'science_lab',
    title: 'Лаборатория и эксперимент',
    category: 'Физика / Химия / Биология',
    caption: 'Наблюдение, гипотеза и экспериментальная проверка',
    src: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <rect width="640" height="480" rx="24" fill="#ECFDF5"/>
        <rect x="36" y="36" width="568" height="408" rx="20" fill="#FFFFFF" stroke="#A7F3D0" stroke-width="2"/>
        <!-- Subtle Grid -->
        <g stroke="#D1FAE5" stroke-width="1.5">
          <line x1="80" y1="110" x2="560" y2="110"/>
          <line x1="80" y1="180" x2="560" y2="180"/>
          <line x1="80" y1="250" x2="560" y2="250"/>
          <line x1="80" y1="320" x2="560" y2="320"/>
          <line x1="80" y1="390" x2="560" y2="390"/>
        </g>
        <!-- Flask -->
        <path d="M210 120 L250 120 L250 190 L312 332 C318 346 308 362 292 362 L168 362 C152 362 142 346 148 332 L210 190 Z" fill="#F0FDF4" stroke="#059669" stroke-width="6" stroke-linejoin="round"/>
        <path d="M174 282 L286 282 L308 332 C312 342 304 354 292 354 L168 354 C156 354 148 342 152 332 Z" fill="#10B981" opacity="0.8"/>
        <rect x="196" y="106" width="68" height="16" rx="8" fill="#064E3B"/>
        <circle cx="222" cy="316" r="9" fill="#FFFFFF" opacity="0.75"/>
        <circle cx="248" cy="296" r="6" fill="#FFFFFF" opacity="0.75"/>
        <circle cx="234" cy="240" r="8" fill="#34D399"/>
        <!-- Chart Panel -->
        <rect x="356" y="132" width="184" height="228" rx="16" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
        <polyline points="384,316 420,270 456,286 496,196 518,178" fill="none" stroke="#059669" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="420" cy="270" r="6" fill="#F59E0B"/>
        <circle cx="496" cy="196" r="6" fill="#F59E0B"/>
        <line x1="380" y1="328" x2="520" y2="328" stroke="#64748B" stroke-width="2.5"/>
        <line x1="380" y1="168" x2="380" y2="328" stroke="#64748B" stroke-width="2.5"/>
      </svg>
    `),
  },
  {
    id: 'math_geometry',
    title: 'Координаты и геометрия',
    category: 'Математика / Информатика',
    caption: 'Графическая модель и числовые закономерности',
    src: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <rect width="640" height="480" rx="24" fill="#EFF6FF"/>
        <rect x="36" y="36" width="568" height="408" rx="20" fill="#FFFFFF" stroke="#BFDBFE" stroke-width="2"/>
        <!-- Grid -->
        <g stroke="#E2E8F0" stroke-width="1.5">
          <line x1="120" y1="70" x2="120" y2="410"/><line x1="200" y1="70" x2="200" y2="410"/>
          <line x1="280" y1="70" x2="280" y2="410"/><line x1="360" y1="70" x2="360" y2="410"/>
          <line x1="440" y1="70" x2="440" y2="410"/><line x1="520" y1="70" x2="520" y2="410"/>
          <line x1="70" y1="120" x2="570" y2="120"/><line x1="70" y1="200" x2="570" y2="200"/>
          <line x1="70" y1="280" x2="570" y2="280"/><line x1="70" y1="360" x2="570" y2="360"/>
        </g>
        <!-- Axes -->
        <line x1="80" y1="320" x2="560" y2="320" stroke="#0F172A" stroke-width="3"/>
        <line x1="200" y1="80" x2="200" y2="400" stroke="#0F172A" stroke-width="3"/>
        <!-- Parabola Curve -->
        <path d="M110 120 Q280 410 490 110" fill="none" stroke="#1D4ED8" stroke-width="6" stroke-linecap="round"/>
        <!-- Geometric Triangle -->
        <polygon points="340,320 470,320 470,185" fill="#F59E0B" opacity="0.22" stroke="#D97706" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="288" cy="264" r="8" fill="#1D4ED8"/>
        <circle cx="470" cy="185" r="8" fill="#D97706"/>
        <text x="546" y="346" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">X</text>
        <text x="176" y="100" font-family="monospace" font-size="18" font-weight="700" fill="#0F172A">Y</text>
      </svg>
    `),
  },
  {
    id: 'literature_book',
    title: 'Текст, смыслы и культура',
    category: 'Литература / Русский язык',
    caption: 'Работа с текстом, цитатой и авторской позицией',
    src: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <rect width="640" height="480" rx="24" fill="#FFFBEB"/>
        <rect x="44" y="44" width="552" height="392" rx="20" fill="#FFFFFF" stroke="#FDE68A" stroke-width="2"/>
        <!-- Open Book -->
        <path d="M112 136 Q216 116 320 150 L320 358 Q216 326 112 344 Z" fill="#FFFDF8" stroke="#1E293B" stroke-width="4" stroke-linejoin="round"/>
        <path d="M528 136 Q424 116 320 150 L320 358 Q424 326 528 344 Z" fill="#FFFDF8" stroke="#1E293B" stroke-width="4" stroke-linejoin="round"/>
        <!-- Left Page Lines -->
        <line x1="146" y1="184" x2="286" y2="196" stroke="#94A3B8" stroke-width="6" stroke-linecap="round"/>
        <line x1="146" y1="222" x2="286" y2="234" stroke="#CBD5E1" stroke-width="6" stroke-linecap="round"/>
        <line x1="146" y1="260" x2="262" y2="270" stroke="#CBD5E1" stroke-width="6" stroke-linecap="round"/>
        <line x1="146" y1="298" x2="274" y2="308" stroke="#F59E0B" stroke-width="7" stroke-linecap="round"/>
        <!-- Right Page Quotation Accent -->
        <rect x="356" y="176" width="136" height="68" rx="12" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2"/>
        <text x="424" y="220" text-anchor="middle" font-family="serif" font-size="38" font-weight="700" fill="#B45309">« »</text>
        <line x1="358" y1="274" x2="492" y2="264" stroke="#CBD5E1" stroke-width="6" stroke-linecap="round"/>
        <line x1="358" y1="308" x2="466" y2="300" stroke="#CBD5E1" stroke-width="6" stroke-linecap="round"/>
      </svg>
    `),
  },
  {
    id: 'geography_globe',
    title: 'Карта мира и ориентиры',
    category: 'География / Окружающий мир',
    caption: 'Пространственный взгляд, маршруты и природные зоны',
    src: svgToDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <rect width="640" height="480" rx="24" fill="#F0F9FF"/>
        <rect x="36" y="36" width="568" height="408" rx="20" fill="#FFFFFF" stroke="#BAE6FD" stroke-width="2"/>
        <!-- Globe -->
        <circle cx="320" cy="240" r="142" fill="#E0F2FE" stroke="#0284C7" stroke-width="5"/>
        <ellipse cx="320" cy="240" rx="72" ry="142" fill="none" stroke="#0284C7" stroke-width="3" opacity="0.65"/>
        <line x1="178" y1="240" x2="462" y2="240" stroke="#0284C7" stroke-width="3" opacity="0.65"/>
        <path d="M196 176 Q320 202 444 176" fill="none" stroke="#0284C7" stroke-width="3" opacity="0.65"/>
        <path d="M196 304 Q320 278 444 304" fill="none" stroke="#0284C7" stroke-width="3" opacity="0.65"/>
        <!-- Stylized Landmasses -->
        <path d="M235 162 C270 142 324 152 344 186 C356 206 324 232 296 226 C266 220 218 190 235 162 Z" fill="#10B981" opacity="0.75"/>
        <path d="M332 256 C366 242 406 258 412 292 C416 318 378 336 350 322 C326 310 314 268 332 256 Z" fill="#10B981" opacity="0.75"/>
        <!-- Route Pin -->
        <circle cx="292" cy="188" r="10" fill="#F59E0B" stroke="#FFFFFF" stroke-width="3"/>
        <circle cx="372" cy="284" r="10" fill="#F59E0B" stroke="#FFFFFF" stroke-width="3"/>
        <path d="M292 188 Q352 214 372 284" fill="none" stroke="#D97706" stroke-width="3.5" stroke-dasharray="7 6"/>
      </svg>
    `),
  },
];

export function getDefaultIllustrationForSubject(subject: string): SlideIllustrationPreset {
  const normalized = (subject || '').toLowerCase();
  if (normalized.includes('истор') || normalized.includes('обществ')) {
    return SLIDE_ILLUSTRATION_PRESETS[0];
  }
  if (normalized.includes('физик') || normalized.includes('хим') || normalized.includes('биолог')) {
    return SLIDE_ILLUSTRATION_PRESETS[2];
  }
  if (normalized.includes('матем') || normalized.includes('информ')) {
    return SLIDE_ILLUSTRATION_PRESETS[3];
  }
  if (normalized.includes('литер') || normalized.includes('русск') || normalized.includes('язык')) {
    return SLIDE_ILLUSTRATION_PRESETS[4];
  }
  if (normalized.includes('географ') || normalized.includes('окруж')) {
    return SLIDE_ILLUSTRATION_PRESETS[5];
  }
  return SLIDE_ILLUSTRATION_PRESETS[1];
}

export function getSlideBlockLabel(target: SlideBlockTarget): string {
  switch (target.kind) {
    case 'stageLabel':
      return 'Подпись этапа';
    case 'title':
      return 'Заголовок слайда';
    case 'subtitle':
      return 'Подзаголовок';
    case 'callout':
      return 'Акцентный блок';
    case 'rightColumnTitle':
      return 'Заголовок правой колонки';
    case 'bullet':
      return `Тезис #${target.index + 1}`;
    case 'rightBullet':
      return `Тезис правой колонки #${target.index + 1}`;
    case 'image':
      return 'Изображение слайда';
  }
}

export function getSlideBlockText(slide: PresentationSlide, target: SlideBlockTarget): string {
  switch (target.kind) {
    case 'stageLabel':
      return slide.stageLabel;
    case 'title':
      return slide.title;
    case 'subtitle':
      return slide.subtitle;
    case 'callout':
      return slide.callout;
    case 'rightColumnTitle':
      return slide.rightColumnTitle;
    case 'bullet':
      return slide.bullets[target.index] ?? '';
    case 'rightBullet':
      return slide.rightColumnBullets[target.index] ?? '';
    case 'image':
      return slide.image?.caption ?? slide.image?.alt ?? '';
  }
}

export function applySlideBlockText(
  slide: PresentationSlide,
  target: SlideBlockTarget,
  value: string
): PresentationSlide {
  switch (target.kind) {
    case 'stageLabel':
      return { ...slide, stageLabel: value };
    case 'title':
      return { ...slide, title: value };
    case 'subtitle':
      return { ...slide, subtitle: value };
    case 'callout':
      return { ...slide, callout: value };
    case 'rightColumnTitle':
      return { ...slide, rightColumnTitle: value };
    case 'bullet': {
      const next = [...slide.bullets];
      next[target.index] = value;
      return { ...slide, bullets: next };
    }
    case 'rightBullet': {
      const next = [...slide.rightColumnBullets];
      next[target.index] = value;
      return { ...slide, rightColumnBullets: next };
    }
    case 'image': {
      if (!slide.image) return slide;
      return {
        ...slide,
        image: { ...slide.image, caption: value },
      };
    }
  }
}

export function updateSlideImage(
  slide: PresentationSlide,
  patch: Partial<SlideImage> | null
): PresentationSlide {
  if (patch === null) {
    return { ...slide, image: null };
  }
  const base: SlideImage = slide.image ?? {
    src: SLIDE_ILLUSTRATION_PRESETS[0].src,
    alt: SLIDE_ILLUSTRATION_PRESETS[0].title,
    caption: SLIDE_ILLUSTRATION_PRESETS[0].caption,
    position: 'right',
    fit: 'contain',
  };
  return {
    ...slide,
    image: {
      ...base,
      ...patch,
    },
  };
}

export function isValidSlideImageSrc(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/')
  );
}
