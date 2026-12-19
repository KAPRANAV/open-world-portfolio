import React, { useState } from 'react';
import { ArrowUpRight, Check, Copy, MapPin, Send, X } from 'lucide-react';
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

const SECTION_TABS: { id: PortfolioZoneId; label: string }[] = [
  { id: 'about', label: 'About' },
  { id: 'projects', label: 'Projects' },
  { id: 'skills', label: 'Skills' },
  { id: 'experience', label: 'Experience' },
  { id: 'contact', label: 'Contact Me' },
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

  if (!openSection) return null;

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
    <div
      className="fixed inset-0 z-40 flex items-center justify-end bg-black/55"
      role="dialog"
      aria-modal="true"
      aria-label="Portfolio details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative h-full w-full max-w-2xl bg-[#181615] border-l border-white/10 text-[#f5f1eb] flex flex-col shadow-2xl">
        {/* Top Drawer Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#fffaf2]">
              {PORTFOLIO_OWNER.name}
            </h2>
            <p className="text-xs text-[#b5aba0] mt-0.5">
              {PORTFOLIO_OWNER.role} · {PORTFOLIO_OWNER.location}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close portfolio drawer"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-[#f5f1eb] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Return to Valley</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs: About | Projects | Skills | Experience | Contact Me */}
        <div className="flex items-center justify-between gap-3 px-6 py-3 border-b border-white/8 bg-[#1e1b19]">
          <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg overflow-x-auto">
            {SECTION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectSection(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  openSection === tab.id
                    ? 'bg-[#d97706] text-white'
                    : 'text-[#d6cec4] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            title="Show glowing ground path to this cabin"
            onClick={() => {
              onDriveToSection(openSection);
              onClose();
            }}
            className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#fdba74] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Show Route</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* ABOUT TAB */}
          {openSection === 'about' && (
            <div className="space-y-7">
              <div className="space-y-3">
                <p className="text-sm text-[#d6cec4] leading-relaxed">{PORTFOLIO_OWNER.bio}</p>
                <p className="text-sm text-[#b5aba0] leading-relaxed">
                  {PORTFOLIO_OWNER.aboutStory}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {PORTFOLIO_OWNER.aboutStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8"
                  >
                    <div className="font-mono tabular-nums text-lg font-semibold text-[#fdba74]">
                      {stat.value}
                    </div>
                    <div className="text-xs text-[#a89f95] mt-0.5">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-4">
                <h4 className="font-display text-base font-semibold text-[#fffaf2]">
                  Engineering Philosophy
                </h4>
                <div className="divide-y divide-white/8 border-t border-white/8">
                  {PORTFOLIO_OWNER.aboutPrinciples.map((p, idx) => (
                    <div key={p.title} className="py-4 space-y-1">
                      <div className="text-sm font-semibold text-[#fffaf2]">
                        0{idx + 1}. {p.title}
                      </div>
                      <p className="text-xs text-[#c6bdb2] leading-relaxed">{p.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PROJECTS TAB */}
          {openSection === 'projects' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-2xl font-bold tracking-tight text-[#fffaf2]">
                  Selected Interactive Works
                </h3>
                <p className="text-sm text-[#b5aba0] mt-1.5 leading-relaxed">
                  Production WebGL applications, realistic terrain & vehicle simulations, and custom
                  GLSL shader systems built for fast startup and 60 FPS across devices.
                </p>
              </div>

              <div className="divide-y divide-white/10">
                {PROJECT_CASE_STUDIES.map((project) => (
                  <article key={project.id} className="py-6 first:pt-2 space-y-3">
                    <div className="flex items-baseline justify-between gap-4">
                      <h4 className="font-display text-lg font-semibold text-[#fffaf2]">
                        {project.index}. {project.title}
                      </h4>
                      <span className="text-xs text-[#a89f95] whitespace-nowrap">
                        {project.category} · {project.year}
                      </span>
                    </div>

                    <p className="text-sm text-[#d6cec4] leading-relaxed">{project.summary}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <div className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8">
                        <div className="text-xs text-[#a89f95]">Measured Outcome</div>
                        <div className="font-mono tabular-nums text-sm font-semibold text-[#fdba74] mt-1">
                          {project.impactMetric}
                        </div>
                        <div className="text-xs text-[#b5aba0] mt-1">{project.impactContext}</div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8">
                        <div className="text-xs text-[#a89f95]">Technical Architecture</div>
                        <p className="text-xs text-[#d6cec4] mt-1 leading-relaxed">
                          {project.architecture}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-[#a89f95]">{project.stack.join(' · ')}</div>
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#fffaf2] hover:text-[#fdba74] transition-colors whitespace-nowrap"
                      >
                        <span>View Case Study</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* SKILLS & PERFORMANCE TAB */}
          {openSection === 'skills' && (
            <div className="space-y-8">
              <div>
                <h3 className="font-display text-2xl font-bold tracking-tight text-[#fffaf2]">
                  Skills & Real-Time WebGL Architecture
                </h3>
                <p className="text-sm text-[#b5aba0] mt-1.5 leading-relaxed">
                  Live engine telemetry from this running forest valley alongside the mobile
                  rendering techniques keeping draw calls and frame times lean.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Frame Rate</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#10b981] mt-1">
                    {telemetry.fps} FPS
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Draw Calls</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#fffaf2] mt-1">
                    {telemetry.drawCalls}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Active Chunks</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#38bdf8] mt-1">
                    {telemetry.activeChunks}/{telemetry.totalChunks}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#221f1d] border border-white/8">
                  <div className="text-xs text-[#a89f95]">Triangles</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#fdba74] mt-1">
                    {(telemetry.triangles / 1000).toFixed(1)}k
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="font-display text-base font-semibold text-[#fffaf2]">
                  Core Engineering Disciplines
                </h4>
                <div className="grid grid-cols-1 gap-4">
                  {SKILL_GROUPS.map((group) => (
                    <div
                      key={group.id}
                      className="p-4 rounded-lg bg-[#221f1d] border border-white/8 space-y-3"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#fffaf2]">{group.title}</div>
                        <div className="text-xs text-[#a89f95] mt-0.5">{group.summary}</div>
                      </div>
                      <div className="space-y-2 pt-1 border-t border-white/8">
                        {group.items.map((item) => (
                          <div key={item.name} className="text-xs">
                            <span className="font-medium text-[#f5f1eb]">{item.name}</span>
                            <span className="text-[#a89f95]"> — {item.detail}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="font-display text-base font-semibold text-[#fffaf2]">
                  Mobile Web Rendering Optimization Strategy
                </h4>
                <div className="divide-y divide-white/8 border-t border-white/8">
                  {MOBILE_OPTIMIZATION_TECHNIQUES.map((tech, idx) => (
                    <div key={tech.id} className="py-4 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-semibold text-[#fffaf2]">
                          0{idx + 1}. {tech.title}
                        </span>
                        <span className="font-mono tabular-nums text-xs text-[#fdba74] whitespace-nowrap">
                          {tech.impact}
                        </span>
                      </div>
                      <p className="text-xs text-[#d6cec4] leading-relaxed">{tech.description}</p>
                      <p className="text-xs text-[#a89f95]">Mobile benefit: {tech.mobileBenefit}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* EXPERIENCE TAB */}
          {openSection === 'experience' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-2xl font-bold tracking-tight text-[#fffaf2]">
                  Career Timeline
                </h3>
                <p className="text-sm text-[#b5aba0] mt-1.5 leading-relaxed">
                  Seven years delivering browser-native 3D graphics, hydrological & terrain
                  simulations, and responsive frontend architecture.
                </p>
              </div>

              <div className="divide-y divide-white/10">
                {EXPERIENCE_MILESTONES.map((exp) => (
                  <div key={exp.id} className="py-6 first:pt-2 space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h4 className="font-display text-lg font-semibold text-[#fffaf2]">
                          {exp.role}
                        </h4>
                        <div className="text-xs text-[#fdba74] mt-0.5">
                          {exp.company} · {exp.location}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#a89f95]">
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
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-2xl font-bold tracking-tight text-[#fffaf2]">
                  Contact Me
                </h3>
                <p className="text-sm text-[#b5aba0] mt-1.5 leading-relaxed">
                  {PORTFOLIO_OWNER.availability}. Send a message about principal creative
                  engineering roles, interactive 3D websites, or technical advisory.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-[#221f1d] border border-white/8">
                <div>
                  <div className="text-xs text-[#a89f95]">Direct Email</div>
                  <div className="font-mono text-sm text-[#fffaf2] mt-0.5">
                    {PORTFOLIO_OWNER.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-[#fffaf2] transition-colors cursor-pointer"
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
                <div className="p-5 rounded-lg bg-[#1d2b24] border border-[#10b981]/40 space-y-2">
                  <div className="text-sm font-semibold text-[#ecfdf5]">
                    Message queued for {PORTFOLIO_OWNER.name}
                  </div>
                  <p className="text-xs text-[#a7f3d0] leading-relaxed">
                    Thanks, {formName}. Your message has been received—feel free to take the
                    Iron Man suit for a twilight flight over the fireflies!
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
                        placeholder="Jordan Rivera"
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
                        placeholder="jordan@company.com"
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
                      placeholder="Tell me about the interactive project or role..."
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
        </div>
      </div>
    </div>
  );
};
