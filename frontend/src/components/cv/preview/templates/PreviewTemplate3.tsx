import { Sparkles } from "lucide-react";
import type { CVPreviewTemplateProps } from "../CVPreviewTemplateProps";
import { getCvTimelineEntries } from "../../../../lib/cvTypes";
import { DescriptionContent } from "../../DescriptionContent";

export function PreviewTemplate3({
  data,
  currentTheme,
  fontMultiplier,
  langTitles,
  locale,
  labels,
}: CVPreviewTemplateProps) {
  const isEn = locale === "en-US";
  const sectionOrder = Array.from(
    new Set(
      (
        data.sectionOrder || [
          "objective",
          "education",
          "experience",
          "activities",
          "certificates",
          "awards",
          "skills",
        ]
      ).map((section) => (section === "projects" ? "activities" : section)),
    ),
  );

  const renderGeneratedBullets =
    data.generationMode === "EDITOR_ONLY" ||
    Boolean(data.revision?.generatedAt);

  const timelineEntries = getCvTimelineEntries(data.activities, data.projects);

  const contactRows = [
    data.phone
      ? { label: isEn ? "Phone:" : "Số điện thoại:", value: data.phone }
      : null,
    data.email ? { label: "Email:", value: data.email } : null,
    data.link ? { label: "Website:", value: data.link } : null,
    data.address
      ? { label: isEn ? "Address:" : "Địa chỉ:", value: data.address }
      : null,
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  const renderSectionHeader = (title: string) => (
    <h2
      className="font-extrabold uppercase tracking-wider pb-1.5 mb-3 border-b-[1.5px]"
      style={{
        color: currentTheme.color,
        borderColor: currentTheme.color,
        fontSize: `${0.95 * fontMultiplier}rem`,
      }}
    >
      {title}
    </h2>
  );

  return (
    <div className="p-10 sm:p-12 flex flex-col justify-between min-h-[297mm] h-auto w-full bg-white text-slate-800">
      <div className="flex-1 w-full">
        {/* Header: Left-aligned clean typography matching executive layout */}
        <div className="mb-7">
          <h1
            className="font-extrabold tracking-tight leading-tight mb-1"
            style={{
              color: currentTheme.color,
              fontSize: `${1.85 * fontMultiplier}rem`,
            }}
          >
            {data.fullName || labels.nameFallback}
          </h1>
          <p
            className="font-medium text-slate-700 mb-3.5"
            style={{ fontSize: `${1.05 * fontMultiplier}rem` }}
          >
            {data.position || labels.positionFallback}
          </p>

          {contactRows.length > 0 && (
            <div
              className="space-y-1 text-slate-700"
              style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
            >
              {contactRows.map((row) => (
                <div key={row.label} className="flex items-baseline gap-2.5">
                  <span className="font-bold text-slate-900 min-w-[104px] shrink-0">
                    {row.label}
                  </span>
                  <span className="text-slate-700 break-words">{row.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dynamic Sections */}
        {sectionOrder.map((secKey) => {
          // 1. Career Objective
          if (secKey === "objective" && data.careerObjective) {
            return (
              <div key="objective" className="mb-6">
                {renderSectionHeader(langTitles.objective)}
                <p
                  className="text-slate-700 leading-relaxed text-justify whitespace-pre-line"
                  style={{ fontSize: `${0.875 * fontMultiplier}rem` }}
                >
                  {data.careerObjective}
                </p>
              </div>
            );
          }

          // 2. Education
          if (
            secKey === "education" &&
            data.education &&
            data.education.length > 0
          ) {
            return (
              <div key="education" className="mb-6">
                {renderSectionHeader(langTitles.education)}
                <div className="divide-y divide-slate-200/80">
                  {data.education.map((edu, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-6 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div
                        className="w-[132px] shrink-0 font-medium text-slate-700 leading-snug"
                        style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                      >
                        {edu.startDate}
                        {edu.startDate && edu.endDate ? " - " : ""}
                        {edu.endDate}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p
                          className="font-bold text-slate-900"
                          style={{ fontSize: `${0.9 * fontMultiplier}rem` }}
                        >
                          {edu.schoolName || labels.schoolFallback}
                        </p>
                        {edu.major && (
                          <p
                            className="font-semibold mt-0.5"
                            style={{
                              color: currentTheme.color,
                              fontSize: `${0.85 * fontMultiplier}rem`,
                            }}
                          >
                            {edu.major}
                          </p>
                        )}
                        {edu.degree && (
                          <p
                            className="text-slate-600 mt-0.5"
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          >
                            {edu.degree}
                          </p>
                        )}
                        {edu.description && (
                          <DescriptionContent
                            text={edu.description}
                            className="text-slate-700 mt-1.5 leading-relaxed text-justify"
                            bulletList={renderGeneratedBullets}
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 3. Work Experience
          if (
            secKey === "experience" &&
            data.workExperience &&
            data.workExperience.length > 0
          ) {
            return (
              <div key="experience" className="mb-6">
                {renderSectionHeader(langTitles.experience)}
                <div className="divide-y divide-slate-200/80">
                  {data.workExperience.map((exp, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-6 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div
                        className="w-[132px] shrink-0 font-medium text-slate-700 leading-snug"
                        style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                      >
                        {exp.startDate}
                        {exp.startDate && exp.endDate ? " - " : ""}
                        {exp.endDate}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p
                          className="font-bold text-slate-900"
                          style={{ fontSize: `${0.9 * fontMultiplier}rem` }}
                        >
                          {exp.companyName || labels.companyFallback}
                        </p>
                        {exp.position && (
                          <p
                            className="font-semibold mt-0.5"
                            style={{
                              color: currentTheme.color,
                              fontSize: `${0.85 * fontMultiplier}rem`,
                            }}
                          >
                            {exp.position}
                          </p>
                        )}
                        {exp.description && (
                          <DescriptionContent
                            text={exp.description}
                            className="text-slate-700 mt-1.5 leading-relaxed text-justify"
                            bulletList={renderGeneratedBullets}
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 4. Activities & Projects
          if (secKey === "activities" && timelineEntries.length > 0) {
            return (
              <div key="activities" className="mb-6">
                {renderSectionHeader(langTitles.activities)}
                <div className="divide-y divide-slate-200/80">
                  {timelineEntries.map(({ entry: act }, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-6 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div
                        className="w-[132px] shrink-0 font-medium text-slate-700 leading-snug"
                        style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                      >
                        {act.startDate}
                        {act.startDate && act.endDate ? " - " : ""}
                        {act.endDate}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p
                          className="font-bold text-slate-900"
                          style={{ fontSize: `${0.9 * fontMultiplier}rem` }}
                        >
                          {act.organizationName}
                        </p>
                        {act.position && (
                          <p
                            className="font-semibold mt-0.5"
                            style={{
                              color: currentTheme.color,
                              fontSize: `${0.85 * fontMultiplier}rem`,
                            }}
                          >
                            {act.position}
                          </p>
                        )}
                        {act.description && (
                          <DescriptionContent
                            text={act.description}
                            className="text-slate-700 mt-1.5 leading-relaxed text-justify"
                            bulletList={renderGeneratedBullets}
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 5. Certificates
          if (
            secKey === "certificates" &&
            data.certificates &&
            data.certificates.length > 0
          ) {
            return (
              <div key="certificates" className="mb-6">
                {renderSectionHeader(langTitles.certificates)}
                <div className="divide-y divide-slate-200/80">
                  {data.certificates.map((cert, idx) => (
                    <div
                      key={idx}
                      className="flex items-baseline gap-6 py-2 first:pt-0 last:pb-0"
                    >
                      <div
                        className="w-[132px] shrink-0 font-medium text-slate-700"
                        style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                      >
                        {cert.date || ""}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span
                          className="font-semibold text-slate-900"
                          style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                        >
                          {cert.name}
                        </span>
                        {cert.issuer && (
                          <span
                            className="text-slate-600 ml-1.5"
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          >
                            ({cert.issuer})
                          </span>
                        )}
                        {cert.credentialUrl && (
                          <p
                            className="text-slate-500 mt-0.5 break-all"
                            style={{ fontSize: `${0.775 * fontMultiplier}rem` }}
                          >
                            {cert.credentialUrl}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 6. Awards
          if (secKey === "awards" && data.awards && data.awards.length > 0) {
            return (
              <div key="awards" className="mb-6">
                {renderSectionHeader(langTitles.awards)}
                <div className="divide-y divide-slate-200/80">
                  {data.awards.map((award, idx) => (
                    <div
                      key={idx}
                      className="flex items-baseline gap-6 py-2 first:pt-0 last:pb-0"
                    >
                      <div
                        className="w-[132px] shrink-0 font-medium text-slate-700"
                        style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                      >
                        {award.date || ""}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span
                          className="font-semibold text-slate-900"
                          style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                        >
                          {award.name}
                        </span>
                        {award.issuer && (
                          <span
                            className="text-slate-600 ml-1.5"
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          >
                            — {award.issuer}
                          </span>
                        )}
                        {award.description && (
                          <p
                            className="text-slate-600 mt-0.5"
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          >
                            {award.description}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 7. Skills (2-column group + description matching screenshot)
          if (secKey === "skills" && data.skills && data.skills.length > 0) {
            return (
              <div key="skills" className="mb-6">
                {renderSectionHeader(langTitles.skills)}
                <div className="divide-y divide-slate-200/80">
                  {data.skills.map((skill, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-6 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div
                        className="w-[132px] shrink-0 font-bold text-slate-900 leading-snug"
                        style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                      >
                        {skill.name}
                      </div>
                      <div className="flex-1 min-w-0">
                        {skill.description && (
                          <DescriptionContent
                            text={skill.description}
                            className="text-slate-700 leading-relaxed"
                            bulletList={renderGeneratedBullets}
                            style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          return null;
        })}
      </div>

      {/* Bottom Watermark */}
      <div
        className="cv-watermark mt-8 pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400 select-none"
        data-watermark="true"
      >
        <span>{labels.page} 1 / 1</span>
        <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
          <Sparkles className="h-3 w-3 text-primary" />
          {labels.createdBy} <b className="text-slate-700">TalentPulse</b> —
          talentpulse.vn
        </span>
      </div>
    </div>
  );
}
