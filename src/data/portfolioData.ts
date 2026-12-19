
import {
  ExperienceMilestone,
  OptimizationTechnique,
  ProjectCaseStudy,
  SkillGroup,
  ZoneDefinition,
} from '../types/portfolio';

export const PORTFOLIO_OWNER = {
  name: 'K A PRANAV',
  studio: 'Personal Portfolio',
  role: 'Full Stack Developer',
  location: 'Thiruvananthapuram, Kerala, India',
  email: 'kapranav011@gmail.com',
  availability: 'Open to learning, collaboration & development opportunities',
  bio: 'Computer Engineering graduate with hands-on experience in full-stack development using React.js, Node.js, Express.js, and MongoDB. Passionate about emerging technologies and building practical applications with modern web technologies and AI tools.',
  aboutStory:
    'I am a Computer Engineering graduate interested in creating useful, user-friendly web applications. Through my internships and personal projects, I have gained practical experience in frontend development, backend APIs, database management, and AI-powered applications. I enjoy exploring new technologies, learning by building, and turning ideas into working products.',
  aboutPrinciples: [
    {
      title: 'Practical Development',
      detail:
        'I enjoy building real-world applications that solve practical problems, combining frontend interfaces with reliable backend functionality.',
    },
    {
      title: 'Continuous Learning',
      detail:
        'I explore emerging technologies and AI tools to improve my development skills and discover better ways to build applications.',
    },
    {
      title: 'User-Friendly Experiences',
      detail:
        'I focus on creating clean, accessible, and visually structured interfaces with useful features and smooth interactions.',
    },
  ],
  aboutStats: [
    { label: 'Internship Experiences', value: '2' },
    { label: 'Featured Projects', value: '2' },
    { label: 'Core Technologies', value: '5+' },
    { label: 'Diploma CGPA', value: '7.62/10' },
  ],
};

export const WORLD_ZONES: ZoneDefinition[] = [
  {
    id: 'about',
    name: 'About Me',
    shortLabel: 'About',
    cabinTitle: 'Valley Entry Display',
    subtitle: 'Introduction, background & development interests',
    x: -16,
    z: 10,
    radius: 8.5,
    accentHex: '#d97706',
    accentNum: 0xd97706,
    spawnX: -12,
    spawnZ: 21,
    spawnHeading: 0.25,
  },
  {
    id: 'projects',
    name: 'My Projects',
    shortLabel: 'Projects',
    cabinTitle: 'Riverbend Showcase',
    subtitle: 'Full-stack & AI-powered applications',
    x: 42,
    z: -36,
    radius: 8.5,
    accentHex: '#ea580c',
    accentNum: 0xea580c,
    spawnX: 34,
    spawnZ: -25,
    spawnHeading: -0.45,
  },
  {
    id: 'skills',
    name: 'Technical Skills',
    shortLabel: 'Skills',
    cabinTitle: 'North Grove Display',
    subtitle: 'Frontend, backend, databases & development tools',
    x: -44,
    z: -34,
    radius: 8.5,
    accentHex: '#0284c7',
    accentNum: 0x0284c7,
    spawnX: -36,
    spawnZ: -23,
    spawnHeading: 0.45,
  },
  {
    id: 'experience',
    name: 'Experience',
    shortLabel: 'Experience',
    cabinTitle: 'Ridge Overlook Display',
    subtitle: 'Internships, education & certifications',
    x: -42,
    z: 44,
    radius: 8.5,
    accentHex: '#059669',
    accentNum: 0x059669,
    spawnX: -32,
    spawnZ: 34,
    spawnHeading: 2.45,
  },
  {
    id: 'contact',
    name: 'Contact Me',
    shortLabel: 'Contact Me',
    cabinTitle: 'Riverside Contact Display',
    subtitle: 'Get in touch and connect with me',
    x: 58,
    z: 42,
    radius: 8.5,
    accentHex: '#eab308',
    accentNum: 0xeab308,
    spawnX: 52,
    spawnZ: 34,
    spawnHeading: -2.4,
  },
];

export const PROJECT_CASE_STUDIES: ProjectCaseStudy[] = [
  {
    id: 'studyai',
    index: '01',
    title: 'StudyAI – AI-Powered Study Platform',
    category: 'Full Stack Development / AI',
    year: '—',
    summary:
      'A full-stack AI-powered study platform that converts uploaded PDF documents into smart notes, quizzes, flashcards, and summaries to make studying easier.',
    impactMetric: 'AI-powered learning content',
    impactContext:
      'Generates structured educational content from uploaded documents using the Groq Llama 3.1 8B model.',
    architecture:
      'React.js frontend with Node.js and Express.js REST APIs, JWT authentication, MongoDB persistence, PDF text extraction and cleaning, and progress tracking.',
    stack: [
      'React.js',
      'Node.js',
      'Express.js',
      'MongoDB',
      'Groq LLM API',
      'JWT',
    ],
    accentColor: '#ea580c',
    liveUrl: '',
    repoUrl: '',
  },
  {
    id: 'rag-application',
    index: '02',
    title: 'RAG Application',
    category: 'AI / Retrieval-Augmented Generation',
    year: '—',
    summary:
      'A Retrieval-Augmented Generation application that answers questions about uploaded PDF documents using semantic search and context-grounded AI responses.',
    impactMetric: 'Document-based question answering',
    impactContext:
      'Uses document retrieval to provide answers based on relevant content from uploaded PDFs.',
    architecture:
      'PDF ingestion and text chunking, local embedding generation with Sentence Transformers, persistent vector storage with ChromaDB, and Groq LLM integration.',
    stack: [
      'Python',
      'Streamlit',
      'ChromaDB',
      'Sentence Transformers',
      'Groq LLM API',
    ],
    accentColor: '#0284c7',
    liveUrl: '',
    repoUrl: '',
  },
];

export const SKILL_GROUPS: SkillGroup[] = [
  {
    id: 'programming',
    title: 'Programming Languages',
    summary: 'Programming skills used to build web applications.',
    items: [
      {
        name: 'JavaScript',
        detail: 'Used for frontend and backend application development.',
      },
    ],
  },
  {
    id: 'frontend',
    title: 'Frontend Development',
    summary: 'Building responsive and user-friendly web interfaces.',
    items: [
      {
        name: 'React.js',
        detail: 'Component-based UI development and interactive dashboards.',
      },
      {
        name: 'Tailwind CSS',
        detail: 'Utility-first styling for clean and responsive interfaces.',
      },
    ],
  },
  {
    id: 'backend',
    title: 'Backend Development',
    summary: 'Building server-side applications and REST APIs.',
    items: [
      {
        name: 'Node.js',
        detail: 'Server-side JavaScript application development.',
      },
      {
        name: 'Express.js',
        detail: 'Backend routing and REST API development.',
      },
    ],
  },
  {
    id: 'database',
    title: 'Database',
    summary: 'Storing and managing application data.',
    items: [
      {
        name: 'MongoDB',
        detail: 'Document-oriented database for application persistence.',
      },
    ],
  },
  {
    id: 'tools',
    title: 'Tools & Platforms',
    summary: 'Tools used for development, design, and collaboration.',
    items: [
      {
        name: 'Git & GitHub',
        detail: 'Version control and source code management.',
      },
      {
        name: 'VS Code',
        detail: 'Code editor and development environment.',
      },
      {
        name: 'Figma',
        detail: 'Interface design and visual planning.',
      },
      {
        name: 'Claude',
        detail: 'AI-assisted learning and development.',
      },
      {
        name: 'Google Antigravity',
        detail: 'AI-assisted development and experimentation.',
      },
    ],
  },
];

export const MOBILE_OPTIMIZATION_TECHNIQUES: OptimizationTechnique[] = [
  {
    id: 'pdf-processing',
    title: 'PDF Text Extraction & Cleaning',
    category: 'Document Processing',
    impact: 'Structured document content',
    description:
      'Extracts and cleans text from uploaded PDF documents to prepare content for AI-powered notes, quizzes, flashcards, summaries, and document question answering.',
    mobileBenefit:
      'Helps present document-derived learning content in a clear and organized interface.',
  },
  {
    id: 'semantic-search',
    title: 'Semantic Search & Document Retrieval',
    category: 'AI Application',
    impact: 'Context-based retrieval',
    description:
      'Uses Sentence Transformers to generate local embeddings and ChromaDB to store and retrieve relevant document chunks for question answering.',
    mobileBenefit:
      'Helps users find relevant information from their uploaded documents.',
  },
  {
    id: 'structured-content',
    title: 'Structured AI Content Generation',
    category: 'LLM Integration',
    impact: 'Organized learning material',
    description:
      'Integrates Groq Llama 3.1 8B with custom prompt engineering and JSON parsing to generate structured educational content.',
    mobileBenefit:
      'Presents generated notes, quizzes, flashcards, and summaries in an organized format.',
  },
  {
    id: 'authentication',
    title: 'JWT Authentication & Data Persistence',
    category: 'Backend Development',
    impact: 'Authenticated application access',
    description:
      'Uses JWT authentication and MongoDB persistence in the StudyAI application to support user authentication and stored application data.',
    mobileBenefit:
      'Supports a consistent application experience with persisted user and study data.',
  },
  {
    id: 'caching',
    title: 'Embedding Deduplication & Response Caching',
    category: 'Application Optimization',
    impact: 'Reduced redundant processing',
    description:
      'Implements content-hash-based embedding deduplication and query-response caching in the RAG application to avoid unnecessary repeated processing and LLM API calls.',
    mobileBenefit:
      'Avoids repeating work when processing previously handled content and queries.',
  },
];

export const EXPERIENCE_MILESTONES: ExperienceMilestone[] = [
  {
    id: 'exp-1',
    period: 'July 2025 — February 2026',
    role: 'MERN Stack Web Development Intern',
    company: 'Luminar Technolab',
    location: 'Trivandrum, India',
    summary:
      'Completed hands-on training in MERN stack web development, gaining practical experience with frontend development, backend applications, REST APIs, and MongoDB.',
    highlights: [
      'Learned to build frontend interfaces using React.js, JavaScript, HTML, CSS, and Bootstrap.',
      'Practiced developing backend applications and REST APIs using Node.js and Express.js.',
      'Worked with MongoDB for storing and managing application data.',
      'Gained hands-on exposure to MongoDB, Express.js, React.js, and Node.js.',
    ],
  },
  {
    id: 'exp-2',
    period: 'November 2024',
    role: 'Frontend Development Intern',
    company: 'White Track Technologies',
    location: 'India',
    summary:
      'Received practical training in frontend web development, focusing on HTML5, CSS3, Bootstrap, and user-friendly web interfaces.',
    highlights: [
      'Received practical training in HTML5, CSS3, and Bootstrap.',
      'Learned the basics of creating user-friendly web interfaces.',
      'Practiced building visually structured frontend layouts.',
    ],
  },
];

// Education details
export const EDUCATION = [
  {
    qualification: 'Diploma in Computer Engineering',
    institution: 'MGM Polytechnic College',
    location: 'Kilimanoor, Trivandrum, Kerala, India',
    period: '2023 — 2025',
    score: '7.62 / 10 CGPA',
  },
];

// Certifications
export const CERTIFICATIONS = [
  {
    name: 'Web Development using Python Django',
    issuer: 'IPCS Global',
  },
  {
    name: 'Front-End Development Internship Certification',
    issuer: 'White Track Technologies',
  },
];

// Contact and social links
export const CONTACT_DETAILS = {
  email: 'kapranav011@gmail.com',
  phone: '+91 7907482381',
  linkedin: 'https://linkedin.com/in/k-a-pranav-4613b7377',
  github: 'https://github.com/KAPRANAV',
};
