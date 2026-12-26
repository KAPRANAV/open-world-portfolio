import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  Code2,
  Copy,
  FolderKanban,
  Mail,
  MapPin,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  EXPERIENCE_MILESTONES,
  MOBILE_OPTIMIZATION_TECHNIQUES,
  PORTFOLIO_OWNER,
  PROJECT_CASE_STUDIES,
  SKILL_GROUPS,
} from '../data/portfolioData';
import { PortfolioZoneId, TelemetrySnapshot } from '../types/portfolio';

interface PortfolioDrawerProps {
  openSection: PortfolioZoneId | null;
  onSelectSection: (section: PortfolioZoneId) => void;
  onClose: () => void;
  onDriveToSection: (section: PortfolioZoneId) => void;
  telemetry: TelemetrySnapshot;
}

const SECTION_TABS: {
  id: PortfolioZoneId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'about', label: 'About', Icon: User },
  { id: 'projects', label: 'Projects', Icon: FolderKanban },
  { id: 'skills', label: 'Skills', Icon: Code2 },
  { id: 'experience', label: 'Experience', Icon: Briefcase },
  { id: 'contact', label: 'Contact', Icon: Mail },
];

export const PortfolioDrawer: React.FC<PortfolioDrawerProps> = ({
  openSection,
  onSelectSection,
  onClose,
  onDriveToSection,
  telemetry,
}) => {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleCopyEmail = () => {
    void navigator.clipboard?.writeText(PORTFOLIO_OWNER.email);
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formEmail.trim() || !formMessage.trim()) return;
    setSubmitted(true);
  };

  return (
    <AnimatePresence>
      {openSection && (
        <motion.div
          key="portfolio-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-md p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Portfolio details"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="portfolio-modal-card"
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="relative w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[#181615] border border-white/12 text-[#f5f1eb] flex flex-col shadow-[0_28px_90px_rgba(0,0,0,0.72)] overflow-hidden"
          >
        {/* Top Modal Header */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 px-5 sm:px-7 py-5 border-b border-white/10 bg-gradient-to-r from-[#221e1b] via-[#1b1917] to-[#181615]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#f59e0b] to-[#b45309] text-white font-display font-bold text-base flex items-center justify-center shrink-0 shadow-lg shadow-[#d97706]/25">
              KP
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#fffaf2] truncate">
                  {PORTFOLIO_OWNER.name}
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f59e0b]/15 border border-[#f59e0b]/30 text-[11px] font-medium text-[#fbbf24]">
                  <Sparkles className="w-3 h-3" />
                  <span>{PORTFOLIO_OWNER.role}</span>
                </span>
              </div>
              <p className="text-xs text-[#a89f94] mt-0.5 truncate">
                {PORTFOLIO_OWNER.location} · {PORTFOLIO_OWNER.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              title="Show glowing ground path to this cabin"
              onClick={() => {
                onDriveToSection(openSection);
                onClose();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#f59e0b]/12 hover:bg-[#f59e0b]/22 border border-[#f59e0b]/30 text-xs font-semibold text-[#fbbf24] transition-colors cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Show Route</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={onClose}
              aria-label="Close portfolio modal"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-[#f5f1eb] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Close</span>
              <X className="w-4 h-4" />
            </motion.button>
          </div>
        </div>

        {/* Centered Navigation Tabs with Sliding Pill Indicator */}
        <div className="px-5 sm:px-7 py-3 border-b border-white/8 bg-[#1e1b19] flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
            {SECTION_TABS.map(({ id, label, Icon }) => {
              const active = openSection === id;
              return (
                <motion.button
                  key={id}
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => onSelectSection(id)}
                  className={`relative inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? 'text-white' : 'text-[#c6bdb2] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="portfolioActiveTab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#d97706] shadow-sm shadow-[#d97706]/30"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">{label}</span>
                </motion.button>
              );
            })}
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              onDriveToSection(openSection);
              onClose();
            }}
            className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f59e0b]/15 text-xs font-medium text-[#fbbf24] shrink-0 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Route</span>
          </motion.button>
        </div>

        {/* Scrollable Content Body with Smooth Section Transition */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={openSection}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="space-y-6"
            >
          {/* ABOUT TAB */}
          {openSection === 'about' && (
            <div className="space-y-6">
              <div className="p-5 rounded-xl bg-[#221f1d]/80 border border-white/8 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#f59e0b]">
                  Profile Overview
                </div>
                <p className="text-sm text-[#ede6dc] leading-relaxed">{PORTFOLIO_OWNER.bio}</p>
                <p className="text-sm text-[#b5aba0] leading-relaxed">
                  {PORTFOLIO_OWNER.aboutStory}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {PORTFOLIO_OWNER.aboutStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="p-4 rounded-xl bg-[#221f1d] border border-white/8 text-center sm:text-left"
                  >
                    <div className="font-mono tabular-nums text-xl font-bold text-[#fbbf24]">
                      {stat.value}
                    </div>
                    <div className="text-xs text-[#a89f95] mt-1">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h4 className="font-display text-sm font-semibold uppercase tracking-wider text-[#d6cec4]">
                  Core Principles
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {PORTFOLIO_OWNER.aboutPrinciples.map((p, idx) => (
                    <div
                      key={p.title}
                      className="p-4 rounded-xl bg-[#221f1d] border border-white/8 space-y-2"
                    >
                      <span className="inline-block font-mono text-[11px] font-semibold text-[#f59e0b]">
                        0{idx + 1}
                      </span>
                      <div className="text-sm font-semibold text-[#fffaf2]">{p.title}</div>
                      <p className="text-xs text-[#b5aba0] leading-relaxed">{p.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PROJECTS TAB */}
          {openSection === 'projects' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-xl font-bold tracking-tight text-[#fffaf2]">
                  Featured Projects
                </h3>
                <p className="text-xs sm:text-sm text-[#a89f94] mt-1">
                  Full-stack applications, AI-powered tools, and interactive web builds.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {PROJECT_CASE_STUDIES.map((project) => (
                  <article
                    key={project.id}
                    className="p-5 rounded-xl bg-[#221f1d] border border-white/10 space-y-4 hover:border-[#f59e0b]/35 transition-colors"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[11px] font-semibold text-[#f59e0b]">
                          {project.index} · {project.category}
                        </span>
                        <h4 className="font-display text-lg font-bold text-[#fffaf2] mt-0.5">
                          {project.title}
                        </h4>
                      </div>
                      <span className="px-2.5 py-1 rounded-md bg-white/6 text-xs font-mono text-[#d6cec4]">
                        {project.year}
                      </span>
                    </div>

                    <p className="text-sm text-[#d6cec4] leading-relaxed">{project.summary}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-lg bg-[#181615] border border-white/8">
                        <div className="text-[11px] uppercase tracking-wider text-[#9b9186]">
                          Outcome
                        </div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-[#fbbf24] mt-1">
                          {project.impactMetric}
                        </div>
                        <div className="text-xs text-[#b5aba0] mt-1">{project.impactContext}</div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-[#181615] border border-white/8">
                        <div className="text-[11px] uppercase tracking-wider text-[#9b9186]">
                          Architecture
                        </div>
                        <p className="text-xs text-[#d6cec4] mt-1 leading-relaxed">
                          {project.architecture}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        {project.stack.map((tech) => (
                          <span
                            key={tech}
                            className="px-2 py-0.5 rounded-md bg-white/6 border border-white/8 text-[11px] text-[#e7dfd5]"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                      {/^https?:\/\//.test(project.liveUrl || project.repoUrl) && (
                        <a
                          href={project.liveUrl || project.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#d97706]/15 hover:bg-[#d97706]/25 border border-[#d97706]/30 text-xs font-semibold text-[#fbbf24] transition-colors whitespace-nowrap"
                        >
                          <span>View Project</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* SKILLS & PERFORMANCE TAB */}
          {openSection === 'skills' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-xl font-bold tracking-tight text-[#fffaf2]">
                  Skills &amp; Real-Time Telemetry
                </h3>
                <p className="text-xs sm:text-sm text-[#a89f94] mt-1">
                  Core technical stack alongside live WebGL engine metrics.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Frame Rate</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#10b981] mt-1">
                    {telemetry.fps} FPS
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Draw Calls</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#fffaf2] mt-1">
                    {telemetry.drawCalls}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Active Chunks</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#38bdf8] mt-1">
                    {telemetry.activeChunks}/{telemetry.totalChunks}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Triangles</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#fbbf24] mt-1">
                    {(telemetry.triangles / 1000).toFixed(1)}k
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SKILL_GROUPS.map((group) => (
                  <div
                    key={group.id}
                    className="p-4 rounded-xl bg-[#221f1d] border border-white/8 space-y-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#fffaf2]">{group.title}</div>
                      <div className="text-xs text-[#a89f95] mt-0.5">{group.summary}</div>
                    </div>
                    <div className="space-y-2 pt-2 border-t border-white/8">
                      {group.items.map((item) => (
                        <div key={item.name} className="text-xs leading-relaxed">
                          <span className="font-semibold text-[#fbbf24]">{item.name}</span>
                          <span className="text-[#b5aba0]"> — {item.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h4 className="font-display text-sm font-semibold uppercase tracking-wider text-[#d6cec4]">
                  WebGL Optimization Techniques
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MOBILE_OPTIMIZATION_TECHNIQUES.map((tech, idx) => (
                    <div
                      key={tech.id}
                      className="p-4 rounded-xl bg-[#221f1d] border border-white/8 space-y-1.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-[#fffaf2]">
                          0{idx + 1}. {tech.title}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-[#fbbf24] whitespace-nowrap">
                          {tech.impact}
                        </span>
                      </div>
                      <p className="text-xs text-[#c6bdb2] leading-relaxed">{tech.description}</p>
                      <p className="text-[11px] text-[#9b9186]">
                        Mobile benefit: {tech.mobileBenefit}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* EXPERIENCE TAB */}
          {openSection === 'experience' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-xl font-bold tracking-tight text-[#fffaf2]">
                  Experience &amp; Internships
                </h3>
                <p className="text-xs sm:text-sm text-[#a89f94] mt-1">
                  Hands-on engineering roles building production web and AI applications.
                </p>
              </div>

              <div className="space-y-4">
                {EXPERIENCE_MILESTONES.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-5 rounded-xl bg-[#221f1d] border border-white/10 space-y-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h4 className="font-display text-base sm:text-lg font-semibold text-[#fffaf2]">
                          {exp.role}
                        </h4>
                        <div className="text-xs font-medium text-[#fbbf24] mt-0.5">
                          {exp.company} · {exp.location}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-md bg-white/6 font-mono tabular-nums text-xs text-[#d6cec4]">
                        {exp.period}
                      </span>
                    </div>
                    <p className="text-sm text-[#d6cec4] leading-relaxed">{exp.summary}</p>
                    <ul className="space-y-1.5 text-xs text-[#b5aba0] list-disc pl-4">
                      {exp.highlights.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CONTACT ME TAB */}
          {openSection === 'contact' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-xl font-bold tracking-tight text-[#fffaf2]">
                  Get in Touch
                </h3>
                <p className="text-xs sm:text-sm text-[#a89f94] mt-1">
                  {PORTFOLIO_OWNER.availability}.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#221f1d] border border-white/10">
                <div>
                  <div className="text-xs text-[#a89f95]">Direct Email</div>
                  <div className="font-mono text-sm text-[#fffaf2] mt-0.5">
                    {PORTFOLIO_OWNER.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-[#fffaf2] transition-colors cursor-pointer"
                >
                  {copiedEmail ? (
                    <Check className="w-3.5 h-3.5 text-[#10b981]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedEmail ? 'Copied' : 'Copy Address'}</span>
                </button>
              </div>

              {submitted ? (
                <div className="p-5 rounded-xl bg-[#1d2b24] border border-[#10b981]/40 space-y-2">
                  <div className="text-sm font-semibold text-[#ecfdf5]">
                    Message queued for {PORTFOLIO_OWNER.name}
                  </div>
                  <p className="text-xs text-[#a7f3d0] leading-relaxed">
                    Thanks, {formName}. Your message has been received.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setFormName('');
                      setFormEmail('');
                      setFormMessage('');
                    }}
                    className="mt-2 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer"
                  >
                    Send Another Note
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#d6cec4]">Name</span>
                      <input
                        type="text"
                        required
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="Your name"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#221f1d] border border-white/12 text-sm text-[#fffaf2] placeholder:text-[#78716c] focus:outline-none focus:border-[#d97706]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#d6cec4]">Email</span>
                      <input
                        type="email"
                        required
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#221f1d] border border-white/12 text-sm text-[#fffaf2] placeholder:text-[#78716c] focus:outline-none focus:border-[#d97706]"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#d6cec4]">Message</span>
                    <textarea
                      required
                      rows={4}
                      value={formMessage}
                      onChange={(e) => setFormMessage(e.target.value)}
                      placeholder="Write your message..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#221f1d] border border-white/12 text-sm text-[#fffaf2] placeholder:text-[#78716c] focus:outline-none focus:border-[#d97706] resize-none"
                    />
                  </label>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#d97706] hover:bg-[#b45309] text-sm font-semibold text-white transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Send Message</span>
                  </button>
                </form>
              )}
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
