import { uid, clone, clampNum } from './utils.js';

export const LEGACY_STORAGE_KEY = 'harvard_resume_builder_v1';
export const PROFILES_STORAGE_KEY = 'harvard_resume_profiles_v2';
export const COFFEE_MUTE_KEY = 'harvard_resume_coffee_muted_v1';
export const THEME_STORAGE_KEY = 'harvard_resume_theme_v1';
export const WELCOME_SEEN_KEY = 'hiremoko_welcome_seen_v1';
export const TOUR_SEEN_KEY = 'hiremoko_tour_seen_v1';


export const PAPER_SIZES = {
  letter: {
    id: 'letter',
    label: 'Short Bond',
    widthIn: 8.5,
    heightIn: 11,
    cssWidth: '8.5in',
    cssHeight: '11in',
    pageSizeCss: 'letter portrait',
    docxW: 12240,
    docxH: 15840
  },
  a4: {
    id: 'a4',
    label: 'A4',
    widthIn: 8.2677,
    heightIn: 11.6929,
    cssWidth: '210mm',
    cssHeight: '297mm',
    pageSizeCss: 'A4 portrait',
    docxW: 11906,
    docxH: 16838
  }
};

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const ACTION_VERBS = new Set([
  'accelerated', 'achieved', 'administered', 'analyzed', 'architected', 'assembled', 'assessed',
  'authored', 'automated', 'balanced', 'built', 'calculated', 'championed', 'co-authored',
  'collaborated', 'compiled', 'completed', 'computed', 'conceived', 'conducted', 'consolidated',
  'constructed', 'consulted', 'coordinated', 'created', 'cultivated', 'debugged', 'decreased',
  'defined', 'delegated', 'delivered', 'demonstrated', 'deployed', 'designed', 'developed',
  'devised', 'diagnosed', 'directed', 'discovered', 'documented', 'drove', 'earned', 'edited',
  'educated', 'eliminated', 'enabled', 'engineered', 'enhanced', 'established', 'evaluated',
  'examined', 'executed', 'expanded', 'expedited', 'experimented', 'facilitated', 'formulated',
  'founded', 'generated', 'guided', 'headed', 'identified', 'implemented', 'improved',
  'increased', 'influenced', 'initiated', 'innovated', 'inspected', 'installed', 'instituted',
  'instructed', 'integrated', 'investigated', 'launched', 'led', 'leveraged', 'maintained',
  'managed', 'mapped', 'maximized', 'mentored', 'migrated', 'minimized', 'modeled', 'modernized',
  'monitored', 'motivated', 'negotiated', 'operated', 'optimized', 'orchestrated', 'organized',
  'originated', 'overhauled', 'oversaw', 'partnered', 'performed', 'pioneered', 'planned',
  'prepared', 'presented', 'prioritized', 'processed', 'produced', 'programmed', 'projected',
  'promoted', 'proposed', 'prototyped', 'proved', 'provided', 'published', 'quantified',
  'raised', 're-engineered', 'reached', 'realized', 'rebuilt', 'recommended', 'reconciled',
  'recorded', 'recruited', 'redesigned', 'reduced', 'refactored', 'refined', 'regulated',
  'reinforced', 'reorganized', 'repaired', 'replaced', 'reported', 'researched', 'resolved',
  'restructured', 'revamped', 'reviewed', 'revised', 'scaled', 'scheduled', 'secured',
  'selected', 'served', 'shaped', 'simplified', 'simulated', 'solved', 'spearheaded',
  'standardized', 'started', 'streamlined', 'strengthened', 'structured', 'studied',
  'succeeded', 'summarized', 'supervised', 'supported', 'surpassed', 'synthesized', 'systematized',
  'targeted', 'taught', 'tested', 'trained', 'transformed', 'translated', 'trimmed', 'tripled',
  'troubleshot', 'uncovered', 'unified', 'upgraded', 'validated', 'verified', 'visualized',
  'won', 'wrote'
]);

/**
 * Section Templates Schema — John Doe hints & layout formats
 */
export const SECTION_TEMPLATES = {
  education: {
    id: 'education',
    name: 'Education',
    badge: 'Academic',
    defaultTitle: 'EDUCATION',
    description: 'School, location, degree & GPA, graduation date, honors & coursework.',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.25;color:#111">
        <div style="display:flex;justify-content:space-between;font-weight:700"><span>State University</span><span>Boston, MA</span></div>
        <div style="display:flex;justify-content:space-between;font-style:italic"><span>B.S. in Computer Science; GPA: 3.85</span><span>May 2026</span></div>
        <div style="padding-left:8px">&bull; Dean&rsquo;s List; Relevant Coursework...</div>
      </div>`,
    fields: {
      primaryLeft: { label: 'Institution', placeholder: 'State University' },
      primaryRight: { label: 'Location', placeholder: 'Boston, MA' },
      secondaryLeft: { label: 'Degree & GPA', placeholder: 'B.S. in Computer Science; GPA: 3.85/4.00' },
      secondaryRight: { label: 'Graduation Date', placeholder: 'Expected May 2027', dateMode: 'single' },
      bulletsLabel: 'Highlights & Coursework',
      bulletPlaceholder: 'Relevant Coursework: Data Structures, Algorithms, Operating Systems'
    }
  },
  experience: {
    id: 'experience',
    name: 'Experience / Role',
    badge: 'Standard',
    defaultTitle: 'EXPERIENCE',
    description: 'Organization, location, role title, date range & action-verb bullets.',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.25;color:#111">
        <div style="display:flex;justify-content:space-between;font-weight:700"><span>Acme Corp</span><span>New York, NY</span></div>
        <div style="display:flex;justify-content:space-between;font-style:italic"><span>Software Engineer</span><span>Jun 2025 &ndash; Present</span></div>
        <div style="padding-left:8px">&bull; Reduced API latency by 30%...</div>
      </div>`,
    fields: {
      primaryLeft: { label: 'Organization', placeholder: 'Acme Corp' },
      primaryRight: { label: 'Location', placeholder: 'New York, NY' },
      secondaryLeft: { label: 'Role / Title', placeholder: 'Software Engineering Intern' },
      secondaryRight: { label: 'Dates', placeholder: 'June 2025 – August 2025', dateMode: 'range' },
      bulletsLabel: 'Impact Bullets',
      bulletPlaceholder: 'Built automated data pipeline in Python, cutting processing time by 35%.'
    }
  },
  project: {
    id: 'project',
    name: 'Project / Leadership',
    badge: 'Projects',
    defaultTitle: 'PROJECTS & LEADERSHIP',
    description: 'Project or club name, link or city, tech stack/role, dates & highlights.',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.25;color:#111">
        <div style="display:flex;justify-content:space-between;font-weight:700"><span>TaskFlow App</span><span>github.com/johndoe/app</span></div>
        <div style="display:flex;justify-content:space-between;font-style:italic"><span>Creator (TypeScript, React)</span><span>Jan 2025 &ndash; Present</span></div>
        <div style="padding-left:8px">&bull; Built real-time task sync for 200+ users...</div>
      </div>`,
    fields: {
      primaryLeft: { label: 'Project / Org', placeholder: 'TaskFlow Web App' },
      primaryRight: { label: 'Link or Location', placeholder: 'github.com/johndoe/taskflow' },
      secondaryLeft: { label: 'Role / Stack', placeholder: 'Creator (TypeScript, React, Node.js)' },
      secondaryRight: { label: 'Dates', placeholder: 'January 2025 – Present', dateMode: 'range' },
      bulletsLabel: 'Highlights',
      bulletPlaceholder: 'Designed real-time collaboration engine used by 200+ students.'
    }
  },
  skills: {
    id: 'skills',
    name: 'Skills & Categories',
    badge: 'Tags',
    defaultTitle: 'SKILLS & INTERESTS',
    description: 'Bold category labels with comma-separated skill lists and tag input.',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.3;color:#111">
        <div><strong>Languages:</strong> Python, TypeScript, Java, SQL</div>
        <div><strong>Tools:</strong> React, Docker, Git, PostgreSQL</div>
      </div>`
  },
  certifications: {
    id: 'certifications',
    name: 'Certifications & Licenses',
    badge: 'Bold + Tags',
    defaultTitle: 'CERTIFICATIONS',
    description: 'Bold certification title/issuer with tag-style list (1 or 2 columns).',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.3;color:#111">
        <div><strong>AWS:</strong> Solutions Architect, Cloud Practitioner</div>
        <div><strong>CompTIA:</strong> Security+, Network+</div>
      </div>`
  },
  summary: {
    id: 'summary',
    name: 'Summary / Objective',
    badge: 'Paragraph',
    defaultTitle: 'SUMMARY',
    description: 'Concise plain-text paragraph (supports bold, italic, and links).',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.3;color:#111">
        Detail-oriented Computer Science graduate focused on full-stack web engineering and reliable backend systems.
      </div>`
  },
  bullets: {
    id: 'bullets',
    name: 'Bullets Only',
    badge: 'Highlights',
    defaultTitle: 'SELECTED HIGHLIGHTS',
    description: 'Standalone bullet points without organization/date sub-headers.',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.3;color:#111;padding-left:8px">
        <div>&bull; Recipient of Dean&rsquo;s Merit Scholarship</div>
        <div>&bull; First Place, University Annual Hackathon</div>
      </div>`
  },
  'simple-list': {
    id: 'simple-list',
    name: 'Simple List',
    badge: 'Awards / Langs',
    defaultTitle: 'HONORS & AWARDS',
    description: 'Clean single-line entries for Awards, Languages, or Publications.',
    previewHtml: `
      <div style="font-size:9.5px;line-height:1.3;color:#111">
        <div><strong>Dean&rsquo;s List</strong> &mdash; All Semesters (2023&ndash;2026)</div>
        <div><strong>Languages:</strong> English (Native), Spanish (Conversational)</div>
      </div>`
  },
  'two-column': {
    id: 'two-column',
    name: 'Two-Column List',
    badge: 'Compact Grid',
    defaultTitle: 'RELEVANT COURSEWORK',
    description: 'Compact 2-column grid for coursework, honors, or affiliations.',
    previewHtml: `
      <div style="font-size:9px;line-height:1.3;color:#111;display:grid;grid-template-columns:1fr 1fr;gap:2px 8px">
        <div>&bull; Operating Systems</div><div>&bull; Distributed Systems</div>
        <div>&bull; Algorithms</div><div>&bull; Database Systems</div>
      </div>`
  }
};

export const DEFAULT_STYLES = {
  paperSize: 'letter',
  fontFamily: "'EB Garamond', 'Times New Roman', Georgia, serif",
  fontSize: 10.5,
  lineHeight: 1.24,
  marginY: 0.48,
  marginX: 0.58,
  sectionGap: 9,
  entryGap: 6
};

export const DEFAULT_PHOTO = {
  enabled: false,
  acknowledged: false,
  size: '1x1',
  border: true,
  contactLayout: 'inline',
  dataUrl: ''
};

export const PHOTO_SPECS = {
  '1x1': { label: '1x1', inches: 1, css: '1in', twips: 1440, emu: 914400 },
  '2x2': { label: '2x2', inches: 2, css: '2in', twips: 2880, emu: 1828800 }
};

// Concise John Doe Sample Data (fits comfortably on 1 page)
export const SAMPLE_DATA = {
  header: {
    name: 'JOHN DOE',
    location: 'Boston, MA',
    phone: '(555) 123-4567',
    email: 'john.doe@email.com',
    linkedin: 'linkedin.com/in/johndoe',
    github: 'github.com/johndoe',
    website: 'johndoe.com',
    separator: ' • '
  },
  styles: { ...DEFAULT_STYLES },
  photo: { ...DEFAULT_PHOTO },
  sections: [
    {
      id: 'sec-education',
      template: 'education',
      title: 'EDUCATION',
      visible: true,
      entries: [
        {
          id: 'edu-1',
          primaryLeft: 'State University',
          primaryRight: 'Boston, MA',
          secondaryLeft: 'B.S. in Computer Science; GPA: 3.85/4.00',
          secondaryRight: 'Expected May 2027',
          bullets: [
            '**Honors:** Dean’s List (All Semesters), Academic Merit Scholarship',
            '**Relevant Coursework:** Data Structures & Algorithms, Operating Systems, Database Systems, Software Engineering'
          ]
        }
      ]
    },
    {
      id: 'sec-experience',
      template: 'experience',
      title: 'EXPERIENCE',
      visible: true,
      entries: [
        {
          id: 'exp-1',
          primaryLeft: 'Acme Software Corp',
          primaryRight: 'New York, NY',
          secondaryLeft: 'Software Engineering Intern',
          secondaryRight: 'June 2026 – August 2026',
          bullets: [
            'Built a Redis-backed API caching service in Python and FastAPI, reducing p95 response latency by **32%** across 5,000+ daily users.',
            'Automated integration tests in CI/CD pipelines, cutting deployment verification time from 25 minutes to 6 minutes.'
          ]
        },
        {
          id: 'exp-2',
          primaryLeft: 'University Computing Lab',
          primaryRight: 'Boston, MA',
          secondaryLeft: 'Undergraduate Teaching Assistant',
          secondaryRight: 'September 2025 – May 2026',
          bullets: [
            'Led weekly lab sections and office hours for 120+ students in Introduction to Algorithms and Systems Programming.'
          ]
        }
      ]
    },
    {
      id: 'sec-projects',
      template: 'project',
      title: 'PROJECTS & LEADERSHIP',
      visible: true,
      entries: [
        {
          id: 'proj-1',
          primaryLeft: 'TaskFlow — Collaborative Study Planner',
          primaryRight: 'github.com/johndoe/taskflow',
          secondaryLeft: 'Creator & Maintainer (TypeScript, React, PostgreSQL)',
          secondaryRight: 'January 2026 – Present',
          bullets: [
            'Engineered real-time schedule syncing and calendar export used by 250+ undergraduate students.'
          ]
        }
      ]
    },
    {
      id: 'sec-skills',
      template: 'skills',
      title: 'SKILLS & INTERESTS',
      visible: true,
      skillsList: [
        { id: 'sk-1', category: 'Languages', items: 'Python, TypeScript, JavaScript, Java, SQL, HTML/CSS' },
        { id: 'sk-2', category: 'Frameworks & Tools', items: 'React, Node.js, FastAPI, Docker, Git, PostgreSQL, Linux' },
        { id: 'sk-3', category: 'Interests', items: 'Open-Source Software, Running, Chess, Technical Writing' }
      ]
    }
  ]
};

// Blank Resume Template — empty inputs with John Doe placeholder hints
export function createBlankResumeData() {
  return {
    header: {
      name: '', location: '', phone: '', email: '', linkedin: '', github: '', website: '', separator: ' • '
    },
    styles: { ...DEFAULT_STYLES },
    photo: { ...DEFAULT_PHOTO },
    sections: [
      {
        id: 'sec-education',
        template: 'education',
        title: 'EDUCATION',
        visible: true,
        entries: [{ id: uid('edu'), primaryLeft: '', primaryRight: '', secondaryLeft: '', secondaryRight: '', bullets: [''] }]
      },
      {
        id: 'sec-experience',
        template: 'experience',
        title: 'EXPERIENCE',
        visible: true,
        entries: [{ id: uid('exp'), primaryLeft: '', primaryRight: '', secondaryLeft: '', secondaryRight: '', bullets: [''] }]
      },
      {
        id: 'sec-projects',
        template: 'project',
        title: 'PROJECTS & LEADERSHIP',
        visible: true,
        entries: []
      },
      {
        id: 'sec-skills',
        template: 'skills',
        title: 'SKILLS & INTERESTS',
        visible: true,
        skillsList: [{ id: uid('sk'), category: '', items: '' }]
      }
    ]
  };
}


/**
 * Validate & migrate imported or legacy JSON resume data
 */
export function validateAndMigrateResumeData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Root JSON must be an object.' };
  }
  if (!raw.header || typeof raw.header !== 'object') {
    return { ok: false, error: 'Missing "header" object.' };
  }
  if (!Array.isArray(raw.sections)) {
    return { ok: false, error: 'Missing "sections" array.' };
  }

  const data = clone(raw);

  const h = data.header;
  const migratedHeader = {
    name: typeof h.name === 'string' ? h.name : '',
    location: typeof h.location === 'string' ? h.location : '',
    phone: typeof h.phone === 'string' ? h.phone : '',
    email: typeof h.email === 'string' ? h.email : '',
    linkedin: typeof h.linkedin === 'string' ? h.linkedin : '',
    github: typeof h.github === 'string' ? h.github : '',
    website: typeof h.website === 'string' ? h.website : '',
    separator: (h.separator === ' | ' || h.separator === ' • ') ? h.separator : ' • '
  };

  if (typeof h.links === 'string' && h.links.trim() && !migratedHeader.linkedin && !migratedHeader.github && !migratedHeader.website) {
    const parts = h.links.split(/\s*[|•,]\s*/).map(s => s.trim()).filter(Boolean);
    const extraSites = [];
    parts.forEach(p => {
      if (/linkedin\.com/i.test(p) && !migratedHeader.linkedin) migratedHeader.linkedin = p;
      else if (/github\.com/i.test(p) && !migratedHeader.github) migratedHeader.github = p;
      else extraSites.push(p);
    });
    if (extraSites.length) migratedHeader.website = extraSites.join(' • ');
  }
  data.header = migratedHeader;

  const rs = (data.styles && typeof data.styles === 'object') ? data.styles : {};
  data.styles = {
    paperSize: (rs.paperSize === 'a4' || rs.paperSize === 'letter') ? rs.paperSize : DEFAULT_STYLES.paperSize,
    fontFamily: typeof rs.fontFamily === 'string' && rs.fontFamily ? rs.fontFamily : DEFAULT_STYLES.fontFamily,
    fontSize: clampNum(rs.fontSize, 8.5, 13, DEFAULT_STYLES.fontSize),
    lineHeight: clampNum(rs.lineHeight, 1.0, 1.6, DEFAULT_STYLES.lineHeight),
    marginY: clampNum(rs.marginY, 0.25, 1.0, DEFAULT_STYLES.marginY),
    marginX: clampNum(rs.marginX, 0.3, 1.1, DEFAULT_STYLES.marginX),
    sectionGap: clampNum(rs.sectionGap, 2, 24, DEFAULT_STYLES.sectionGap),
    entryGap: clampNum(rs.entryGap, 1, 20, DEFAULT_STYLES.entryGap)
  };

  const rp = (data.photo && typeof data.photo === 'object') ? data.photo : {};
  const validDataUrl = (typeof rp.dataUrl === 'string' && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rp.dataUrl) && rp.dataUrl.length <= 2 * 1024 * 1024)
    ? rp.dataUrl
    : '';
  data.photo = {
    enabled: Boolean(rp.enabled && rp.acknowledged && validDataUrl),
    acknowledged: Boolean(rp.acknowledged),
    size: rp.size === '2x2' ? '2x2' : '1x1',
    border: rp.border !== false,
    contactLayout: rp.contactLayout === 'stacked' ? 'stacked' : 'inline',
    dataUrl: validDataUrl
  };

  data.sections = data.sections
    .filter(s => s && typeof s === 'object')
    .map((sec, idx) => {
      const id = typeof sec.id === 'string' && sec.id ? sec.id : uid(`sec-${idx}`);
      let template = sec.template;
      if (!template || !SECTION_TEMPLATES[template]) {
        if (sec.type === 'skills' || Array.isArray(sec.skillsList)) template = 'skills';
        else if (id === 'sec-education' || /education/i.test(sec.title || '')) template = 'education';
        else if (id === 'sec-projects' || /project/i.test(sec.title || '')) template = 'project';
        else if (typeof sec.summaryText === 'string') template = 'summary';
        else if (Array.isArray(sec.bullets) && !sec.entries) template = 'bullets';
        else template = 'experience';
      }

      const out = {
        id,
        template,
        title: typeof sec.title === 'string' ? sec.title : SECTION_TEMPLATES[template].defaultTitle,
        visible: sec.visible !== false,
        columns: sec.columns === 2 ? 2 : (sec.columns === 1 ? 1 : (template === 'two-column' ? 2 : 1))
      };

      if (template === 'skills' || template === 'certifications') {
        out.skillsList = Array.isArray(sec.skillsList)
          ? sec.skillsList.map(sk => ({
              id: typeof sk?.id === 'string' && sk.id ? sk.id : uid('sk'),
              category: typeof sk?.category === 'string' ? sk.category : '',
              items: typeof sk?.items === 'string' ? sk.items : ''
            }))
          : [];
      } else if (template === 'summary') {
        out.summaryText = typeof sec.summaryText === 'string' ? sec.summaryText : '';
      } else if (template === 'bullets') {
        out.bullets = Array.isArray(sec.bullets) ? sec.bullets.map(b => String(b ?? '')) : [];
      } else if (template === 'simple-list') {
        out.items = Array.isArray(sec.items)
          ? sec.items.map(it => ({
              id: typeof it?.id === 'string' && it.id ? it.id : uid('item'),
              label: typeof it?.label === 'string' ? it.label : '',
              detail: typeof it?.detail === 'string' ? it.detail : ''
            }))
          : [];
      } else if (template === 'two-column') {
        out.items = Array.isArray(sec.items)
          ? sec.items.map(it => ({
              id: typeof it?.id === 'string' && it.id ? it.id : uid('col'),
              text: typeof it?.text === 'string' ? it.text : '',
              meta: typeof it?.meta === 'string' ? it.meta : ''
            }))
          : [];
      } else {
        out.entries = Array.isArray(sec.entries)
          ? sec.entries.map(en => ({
              id: typeof en?.id === 'string' && en.id ? en.id : uid('entry'),
              primaryLeft: typeof en?.primaryLeft === 'string' ? en.primaryLeft : '',
              primaryRight: typeof en?.primaryRight === 'string' ? en.primaryRight : '',
              secondaryLeft: typeof en?.secondaryLeft === 'string' ? en.secondaryLeft : '',
              secondaryRight: typeof en?.secondaryRight === 'string' ? en.secondaryRight : '',
              bulletColumns: en?.bulletColumns === 2 ? 2 : 1,
              bullets: Array.isArray(en?.bullets) ? en.bullets.map(b => String(b ?? '')) : []
            }))
          : [];
      }
      return out;
    });

  return { ok: true, data };
}

