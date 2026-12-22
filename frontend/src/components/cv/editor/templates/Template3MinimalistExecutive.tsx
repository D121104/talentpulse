import { MoveUp, MoveDown, Plus, Trash2, Sparkles } from "lucide-react";
import { InlineText, resolveFontSizePx } from "../InlineText";
import type { CVEditorTemplateProps } from "../CVTemplateProps";
import type { ActivityEntry, ProjectEntry } from "../../../../lib/cvTypes";
import { hasMeaningfulCvEntry } from "../../../../lib/cvTypes";

export function Template3MinimalistExecutive({
  locale,
  currentTheme,
  labels,
  currentFont,
  fontMultiplier,
  fullName,
  setFullName,
  position,
  setPosition,
  phone,
  setPhone,
  email,
  setEmail,
  link,
  setLink,
  address,
  setAddress,
  careerObjective,
  setCareerObjective,
  education,
  setEducation,
  workExperience,
  setWorkExperience,
  skills,
  setSkills,
  activities,
  setActivities,
  projects,
  setProjects,
  certificates,
  setCertificates,
  awards,
  setAwards,
  visibleSections,
  sectionOrder,
  moveSection,
  sectionLabels,
  markDirty,
  pageCount,
  bulletDescriptions,
}: CVEditorTemplateProps) {
  const isEn = locale === "en-US";

  const timelineEntries = [
    ...activities.map((entry, index) => ({
      kind: "activity" as const,
      index,
      entry,
    })),
    ...projects.map((entry, index) => ({
      kind: "project" as const,
      index,
      entry: {
        organizationName: entry.projectName,
        position: entry.role,
        startDate: entry.startDate,
        endDate: entry.endDate,
        description:
          entry.description ||
          entry.technologies
            ?.filter((technology) => technology.trim())
            .join(", "),
      },
    })),
  ];

  const updateTimelineEntry = (
    kind: "activity" | "project",
    index: number,
    field:
      | "organizationName"
      | "projectName"
      | "position"
      | "role"
      | "startDate"
      | "endDate"
      | "description",
    value: string,
  ) => {
    if (kind === "project") {
      setProjects((prev) =>
        prev.map((item, itemIndex) =>
          itemIndex === index
            ? ({ ...item, [field]: value } as ProjectEntry)
            : item,
        ),
      );
    } else {
      setActivities((prev) =>
        prev.map((item, itemIndex) =>
          itemIndex === index
            ? ({ ...item, [field]: value } as ActivityEntry)
            : item,
        ),
      );
    }
  };

  const renderSectionToolbar = (
    sectionKey: string,
    secIdx: number,
    onAdd?: () => void,
  ) => (
    <div className="flex items-center gap-1 print:hidden">
      <div className="flex items-center gap-1 opacity-0 group-hover/sec:opacity-100 transition-opacity">
        {secIdx > 0 && (
          <button
            type="button"
            onClick={() => moveSection(sectionKey, "up")}
            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
            title={labels.moveUp}
          >
            <MoveUp className="h-3.5 w-3.5" />
          </button>
        )}
        {secIdx < sectionOrder.length - 1 && (
          <button
            type="button"
            onClick={() => moveSection(sectionKey, "down")}
            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
            title={labels.moveDown}
          >
            <MoveDown className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer opacity-75 hover:opacity-100 ml-1"
        >
          <Plus className="h-3 w-3" />
          <span>{labels.add}</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="p-10 sm:p-12 flex flex-col justify-between min-h-[297mm] h-auto w-full bg-white text-slate-800">
      <div className="flex-1 w-full">
        {/* Header: Left-aligned executive layout */}
        <div className="mb-7">
          <div className="mb-1">
            <InlineText
              value={fullName}
              onChange={(v) => {
                setFullName(v);
                markDirty();
              }}
              placeholder={labels.fullNamePlaceholder}
              asTitle={true}
              className="font-extrabold tracking-tight leading-tight max-w-full"
              style={{
                color: currentTheme.color,
                fontSize: `${1.85 * fontMultiplier}rem`,
              }}
              defaultFontSizePx={resolveFontSizePx(1.85 * fontMultiplier * 16)}
              defaultFontFamily={currentFont.family}
              defaultColor={currentTheme.color}
            />
          </div>

          <div className="mb-3.5">
            <InlineText
              value={position}
              onChange={(v) => {
                setPosition(v);
                markDirty();
              }}
              placeholder={labels.positionPlaceholder}
              className="font-medium text-slate-700 max-w-full"
              style={{ fontSize: `${1.05 * fontMultiplier}rem` }}
              defaultFontSizePx={resolveFontSizePx(1.05 * fontMultiplier * 16)}
              defaultFontFamily={currentFont.family}
              defaultColor="#334155"
            />
          </div>

          <div
            className="space-y-1 text-slate-700"
            style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
          >
            <div className="flex items-baseline gap-2.5">
              <span className="font-bold text-slate-900 min-w-[104px] shrink-0">
                {isEn ? "Phone:" : "Số điện thoại:"}
              </span>
              <div className="flex-1 min-w-0">
                <InlineText
                  value={phone}
                  onChange={(v) => {
                    setPhone(v);
                    markDirty();
                  }}
                  placeholder="0123 456 789"
                  className="text-slate-700"
                  defaultFontSizePx={resolveFontSizePx(
                    0.85 * fontMultiplier * 16,
                  )}
                  defaultFontFamily={currentFont.family}
                />
              </div>
            </div>

            <div className="flex items-baseline gap-2.5">
              <span className="font-bold text-slate-900 min-w-[104px] shrink-0">
                Email:
              </span>
              <div className="flex-1 min-w-0">
                <InlineText
                  value={email}
                  onChange={(v) => {
                    setEmail(v);
                    markDirty();
                  }}
                  placeholder="email@example.com"
                  className="text-slate-700"
                  defaultFontSizePx={resolveFontSizePx(
                    0.85 * fontMultiplier * 16,
                  )}
                  defaultFontFamily={currentFont.family}
                />
              </div>
            </div>

            <div className="flex items-baseline gap-2.5">
              <span className="font-bold text-slate-900 min-w-[104px] shrink-0">
                Website:
              </span>
              <div className="flex-1 min-w-0">
                <InlineText
                  value={link}
                  onChange={(v) => {
                    setLink(v);
                    markDirty();
                  }}
                  placeholder="linkedin.com/in/username"
                  className="text-slate-700"
                  defaultFontSizePx={resolveFontSizePx(
                    0.85 * fontMultiplier * 16,
                  )}
                  defaultFontFamily={currentFont.family}
                />
              </div>
            </div>

            <div className="flex items-baseline gap-2.5">
              <span className="font-bold text-slate-900 min-w-[104px] shrink-0">
                {isEn ? "Address:" : "Địa chỉ:"}
              </span>
              <div className="flex-1 min-w-0">
                <InlineText
                  value={address}
                  onChange={(v) => {
                    setAddress(v);
                    markDirty();
                  }}
                  placeholder={labels.addressPlaceholder}
                  className="text-slate-700"
                  defaultFontSizePx={resolveFontSizePx(
                    0.85 * fontMultiplier * 16,
                  )}
                  defaultFontFamily={currentFont.family}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Sections */}
        {sectionOrder.map((sectionKey, secIdx) => {
          // 1. MỤC TIÊU NGHỀ NGHIỆP
          if (sectionKey === "objective" && visibleSections.objective) {
            return (
              <div key="objective" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-2.5 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.objective}
                  </h2>
                  {renderSectionToolbar("objective", secIdx)}
                </div>
                <InlineText
                  multiline={true}
                  rows={2}
                  value={careerObjective}
                  onChange={(v) => {
                    setCareerObjective(v);
                    markDirty();
                  }}
                  placeholder={labels.objectivePlaceholder}
                  className="text-slate-700 leading-relaxed text-justify"
                  style={{ fontSize: `${0.875 * fontMultiplier}rem` }}
                  defaultFontSizePx={resolveFontSizePx(
                    0.875 * fontMultiplier * 16,
                  )}
                  defaultFontFamily={currentFont.family}
                />
              </div>
            );
          }

          // 2. HỌC VẤN
          if (sectionKey === "education" && visibleSections.education) {
            return (
              <div key="education" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-3 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.education}
                  </h2>
                  {renderSectionToolbar("education", secIdx, () => {
                    setEducation((prev) => [
                      ...prev,
                      {
                        schoolName: "",
                        major: "",
                        startDate: "",
                        endDate: "",
                        description: "",
                      },
                    ]);
                    markDirty();
                  })}
                </div>

                <div className="divide-y divide-slate-200/80">
                  {education.map((edu, idx) => (
                    <div
                      key={idx}
                      data-cv-empty-entry={
                        !hasMeaningfulCvEntry(edu) ? "true" : undefined
                      }
                      className="group relative flex items-start gap-6 py-2.5 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 transition-all pr-14"
                    >
                      <div className="absolute right-2 top-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-white border border-slate-200 shadow-sm rounded-lg p-0.5 print:hidden">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEducation((prev) => {
                                const arr = [...prev];
                                [arr[idx], arr[idx - 1]] = [
                                  arr[idx - 1],
                                  arr[idx],
                                ];
                                return arr;
                              });
                              markDirty();
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                            title={labels.moveUp}
                          >
                            <MoveUp className="h-3 w-3" />
                          </button>
                        )}
                        {idx < education.length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEducation((prev) => {
                                const arr = [...prev];
                                [arr[idx], arr[idx + 1]] = [
                                  arr[idx + 1],
                                  arr[idx],
                                ];
                                return arr;
                              });
                              markDirty();
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                            title={labels.moveDown}
                          >
                            <MoveDown className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEducation((prev) =>
                              prev.filter((_, i) => i !== idx),
                            );
                            markDirty();
                          }}
                          className="p-1 hover:bg-red-50 rounded text-red-500 cursor-pointer"
                          title={labels.removeSection}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="w-[132px] shrink-0 flex items-center gap-1 text-slate-700 text-xs font-medium pt-0.5">
                        <InlineText
                          value={edu.startDate || ""}
                          onChange={(v) => {
                            setEducation((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, startDate: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.startDatePlaceholder}
                          className="w-14"
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <span>-</span>
                        <InlineText
                          value={edu.endDate || ""}
                          onChange={(v) => {
                            setEducation((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, endDate: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.endDatePlaceholder}
                          className="w-14"
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <InlineText
                          value={edu.schoolName || ""}
                          onChange={(v) => {
                            setEducation((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, schoolName: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.schoolPlaceholder}
                          className="font-bold text-slate-900 block"
                          style={{ fontSize: `${0.9 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.9 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <InlineText
                          value={edu.major || ""}
                          onChange={(v) => {
                            setEducation((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, major: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.majorPlaceholder}
                          className="font-semibold block mt-0.5"
                          style={{
                            color: currentTheme.color,
                            fontSize: `${0.85 * fontMultiplier}rem`,
                          }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.85 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                          defaultColor={currentTheme.color}
                        />
                        <InlineText
                          value={edu.degree || ""}
                          onChange={(v) => {
                            setEducation((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, degree: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.degreePlaceholder}
                          className="text-slate-600 block mt-0.5"
                          style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <InlineText
                          multiline={true}
                          rows={1}
                          value={edu.description || ""}
                          bulletList={bulletDescriptions}
                          onChange={(v) => {
                            setEducation((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, description: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.educationDescriptionPlaceholder}
                          className="text-slate-700 mt-1 block leading-relaxed"
                          style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 3. KINH NGHIỆM LÀM VIỆC
          if (sectionKey === "experience" && visibleSections.experience) {
            return (
              <div key="experience" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-3 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.experience}
                  </h2>
                  {renderSectionToolbar("experience", secIdx, () => {
                    setWorkExperience((prev) => [
                      ...prev,
                      {
                        companyName: "",
                        position: "",
                        startDate: "",
                        endDate: "",
                        description: "",
                      },
                    ]);
                    markDirty();
                  })}
                </div>

                <div className="divide-y divide-slate-200/80">
                  {workExperience.map((exp, idx) => (
                    <div
                      key={idx}
                      data-cv-empty-entry={
                        !hasMeaningfulCvEntry(exp) ? "true" : undefined
                      }
                      className="group relative flex items-start gap-6 py-2.5 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 transition-all pr-14"
                    >
                      <div className="absolute right-2 top-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-white border border-slate-200 shadow-sm rounded-lg p-0.5 print:hidden">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setWorkExperience((prev) => {
                                const arr = [...prev];
                                [arr[idx], arr[idx - 1]] = [
                                  arr[idx - 1],
                                  arr[idx],
                                ];
                                return arr;
                              });
                              markDirty();
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                            title={labels.moveUp}
                          >
                            <MoveUp className="h-3 w-3" />
                          </button>
                        )}
                        {idx < workExperience.length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setWorkExperience((prev) => {
                                const arr = [...prev];
                                [arr[idx], arr[idx + 1]] = [
                                  arr[idx + 1],
                                  arr[idx],
                                ];
                                return arr;
                              });
                              markDirty();
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                            title={labels.moveDown}
                          >
                            <MoveDown className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setWorkExperience((prev) =>
                              prev.filter((_, i) => i !== idx),
                            );
                            markDirty();
                          }}
                          className="p-1 hover:bg-red-50 rounded text-red-500 cursor-pointer"
                          title={labels.removeSection}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="w-[132px] shrink-0 flex items-center gap-1 text-slate-700 text-xs font-medium pt-0.5">
                        <InlineText
                          value={exp.startDate || ""}
                          onChange={(v) => {
                            setWorkExperience((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, startDate: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.startDatePlaceholder}
                          className="w-14"
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <span>-</span>
                        <InlineText
                          value={exp.endDate || ""}
                          onChange={(v) => {
                            setWorkExperience((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, endDate: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.endDatePlaceholder}
                          className="w-14"
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <InlineText
                          value={exp.companyName || ""}
                          onChange={(v) => {
                            setWorkExperience((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, companyName: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.companyPlaceholder}
                          className="font-bold text-slate-900 block"
                          style={{ fontSize: `${0.9 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.9 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <InlineText
                          value={exp.position || ""}
                          onChange={(v) => {
                            setWorkExperience((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, position: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.workPositionPlaceholder}
                          className="font-semibold block mt-0.5"
                          style={{
                            color: currentTheme.color,
                            fontSize: `${0.85 * fontMultiplier}rem`,
                          }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.85 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                          defaultColor={currentTheme.color}
                        />
                        <InlineText
                          multiline={true}
                          rows={2}
                          value={exp.description || ""}
                          bulletList={bulletDescriptions}
                          onChange={(v) => {
                            setWorkExperience((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, description: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.workDescriptionPlaceholder}
                          className="text-slate-700 mt-1 block leading-relaxed text-justify"
                          style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 4. KỸ NĂNG CHUYÊN MÔN
          if (sectionKey === "skills" && visibleSections.skills) {
            return (
              <div key="skills" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-3 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.skills}
                  </h2>
                  {renderSectionToolbar("skills", secIdx, () => {
                    setSkills((prev) => [...prev, { name: "", description: "" }]);
                    markDirty();
                  })}
                </div>

                <div className="divide-y divide-slate-200/80">
                  {skills.map((skill, idx) => (
                    <div
                      key={idx}
                      data-cv-empty-entry={
                        !hasMeaningfulCvEntry(skill) ? "true" : undefined
                      }
                      className="group relative flex items-start gap-6 py-2 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 transition-all pr-14"
                    >
                      <div className="w-[132px] shrink-0">
                        <InlineText
                          value={skill.name || ""}
                          onChange={(v) => {
                            setSkills((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, name: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.skillNamePlaceholder}
                          className="font-bold text-slate-900"
                          style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.85 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <InlineText
                          multiline={true}
                          rows={1}
                          value={skill.description || ""}
                          bulletList={bulletDescriptions}
                          onChange={(v) => {
                            setSkills((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, description: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.skillDescriptionPlaceholder}
                          className="text-slate-700 leading-relaxed"
                          style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.85 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>

                      <div className="absolute right-1.5 top-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-white border border-slate-200 shadow-sm rounded-lg p-0.5 print:hidden">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSkills((prev) => {
                                const arr = [...prev];
                                [arr[idx], arr[idx - 1]] = [
                                  arr[idx - 1],
                                  arr[idx],
                                ];
                                return arr;
                              });
                              markDirty();
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                            title={labels.moveUp}
                          >
                            <MoveUp className="h-3 w-3" />
                          </button>
                        )}
                        {idx < skills.length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSkills((prev) => {
                                const arr = [...prev];
                                [arr[idx], arr[idx + 1]] = [
                                  arr[idx + 1],
                                  arr[idx],
                                ];
                                return arr;
                              });
                              markDirty();
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                            title={labels.moveDown}
                          >
                            <MoveDown className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSkills((prev) =>
                              prev.filter((_, i) => i !== idx),
                            );
                            markDirty();
                          }}
                          className="p-1 hover:bg-red-50 rounded text-red-500 cursor-pointer"
                          title={labels.removeSkill}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 5. HOẠT ĐỘNG & DỰ ÁN
          if (sectionKey === "activities" && visibleSections.activities) {
            return (
              <div key="activities" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-3 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.activities}
                  </h2>
                  {renderSectionToolbar("activities", secIdx, () => {
                    setActivities((prev) => [
                      ...prev,
                      {
                        organizationName: "",
                        position: "",
                        startDate: "",
                        endDate: "",
                        description: "",
                      },
                    ]);
                    markDirty();
                  })}
                </div>

                <div className="divide-y divide-slate-200/80">
                  {timelineEntries.map(
                    ({ kind, index: entryIndex, entry: act }, idx) => (
                      <div
                        key={idx}
                        data-cv-empty-entry={
                          !hasMeaningfulCvEntry(act) ? "true" : undefined
                        }
                        className="group relative flex items-start gap-6 py-2.5 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 transition-all pr-14"
                      >
                        <div className="absolute right-2 top-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-white border border-slate-200 shadow-sm rounded-lg p-0.5 print:hidden">
                          {kind === "activity" && entryIndex > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActivities((prev) => {
                                  const arr = [...prev];
                                  [arr[entryIndex], arr[entryIndex - 1]] = [
                                    arr[entryIndex - 1],
                                    arr[entryIndex],
                                  ];
                                  return arr;
                                });
                                markDirty();
                              }}
                              className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                              title={labels.moveUp}
                            >
                              <MoveUp className="h-3 w-3" />
                            </button>
                          )}
                          {kind === "activity" &&
                            entryIndex < activities.length - 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActivities((prev) => {
                                    const arr = [...prev];
                                    [arr[entryIndex], arr[entryIndex + 1]] = [
                                      arr[entryIndex + 1],
                                      arr[entryIndex],
                                    ];
                                    return arr;
                                  });
                                  markDirty();
                                }}
                                className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                                title={labels.moveDown}
                              >
                                <MoveDown className="h-3 w-3" />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => {
                              if (kind === "project") {
                                setProjects((prev) =>
                                  prev.filter((_, i) => i !== entryIndex),
                                );
                              } else {
                                setActivities((prev) =>
                                  prev.filter((_, i) => i !== entryIndex),
                                );
                              }
                              markDirty();
                            }}
                            className="p-1 hover:bg-red-50 rounded text-red-500 cursor-pointer"
                            title={labels.removeSection}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="w-[132px] shrink-0 flex items-center gap-1 text-slate-700 text-xs font-medium pt-0.5">
                          <InlineText
                            value={act.startDate || ""}
                            onChange={(v) => {
                              updateTimelineEntry(
                                kind,
                                entryIndex,
                                "startDate",
                                v,
                              );
                              markDirty();
                            }}
                            placeholder={labels.startDatePlaceholder}
                            className="w-14"
                            defaultFontSizePx={resolveFontSizePx(
                              0.825 * fontMultiplier * 16,
                            )}
                            defaultFontFamily={currentFont.family}
                          />
                          <span>-</span>
                          <InlineText
                            value={act.endDate || ""}
                            onChange={(v) => {
                              updateTimelineEntry(
                                kind,
                                entryIndex,
                                "endDate",
                                v,
                              );
                              markDirty();
                            }}
                            placeholder={labels.endDatePlaceholder}
                            className="w-14"
                            defaultFontSizePx={resolveFontSizePx(
                              0.825 * fontMultiplier * 16,
                            )}
                            defaultFontFamily={currentFont.family}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <InlineText
                            value={act.organizationName || ""}
                            onChange={(v) => {
                              updateTimelineEntry(
                                kind,
                                entryIndex,
                                kind === "project"
                                  ? "projectName"
                                  : "organizationName",
                                v,
                              );
                              markDirty();
                            }}
                            placeholder={labels.activityNamePlaceholder}
                            className="font-bold text-slate-900 block"
                            style={{ fontSize: `${0.9 * fontMultiplier}rem` }}
                            defaultFontSizePx={resolveFontSizePx(
                              0.9 * fontMultiplier * 16,
                            )}
                            defaultFontFamily={currentFont.family}
                          />
                          <InlineText
                            value={act.position || ""}
                            onChange={(v) => {
                              updateTimelineEntry(
                                kind,
                                entryIndex,
                                kind === "project" ? "role" : "position",
                                v,
                              );
                              markDirty();
                            }}
                            placeholder={labels.activityPositionPlaceholder}
                            className="font-semibold block mt-0.5"
                            style={{
                              color: currentTheme.color,
                              fontSize: `${0.85 * fontMultiplier}rem`,
                            }}
                            defaultFontSizePx={resolveFontSizePx(
                              0.85 * fontMultiplier * 16,
                            )}
                            defaultFontFamily={currentFont.family}
                            defaultColor={currentTheme.color}
                          />
                          <InlineText
                            multiline={true}
                            rows={1}
                            value={act.description || ""}
                            bulletList={bulletDescriptions && kind === "project"}
                            onChange={(v) => {
                              updateTimelineEntry(
                                kind,
                                entryIndex,
                                "description",
                                v,
                              );
                              markDirty();
                            }}
                            placeholder={labels.activityDescriptionPlaceholder}
                            className="text-slate-700 mt-1 block leading-relaxed"
                            style={{ fontSize: `${0.825 * fontMultiplier}rem` }}
                            defaultFontSizePx={resolveFontSizePx(
                              0.825 * fontMultiplier * 16,
                            )}
                            defaultFontFamily={currentFont.family}
                          />
                        </div>
                      </div>
                    ),
                  )}
                </div>
              </div>
            );
          }

          // 6. CHỨNG CHỈ
          if (sectionKey === "certificates" && visibleSections.certificates) {
            return (
              <div key="certificates" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-3 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.certificates}
                  </h2>
                  {renderSectionToolbar("certificates", secIdx, () => {
                    setCertificates((prev) => [...prev, { name: "", date: "" }]);
                    markDirty();
                  })}
                </div>
                <div className="divide-y divide-slate-200/80">
                  {certificates.map((cert, idx) => (
                    <div
                      key={idx}
                      data-cv-empty-entry={
                        !hasMeaningfulCvEntry(cert) ? "true" : undefined
                      }
                      className="group relative flex items-start gap-6 py-2 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 pr-8"
                    >
                      <div className="w-[132px] shrink-0">
                        <InlineText
                          value={cert.date || ""}
                          onChange={(v) => {
                            setCertificates((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, date: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.yearPlaceholder}
                          className="text-slate-700 text-xs font-medium"
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <InlineText
                          value={cert.name || ""}
                          onChange={(v) => {
                            setCertificates((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, name: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.certificateNamePlaceholder}
                          className="text-slate-900 font-semibold block"
                          style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.85 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <div className="flex flex-wrap gap-3 mt-0.5">
                          <InlineText
                            value={cert.issuer || ""}
                            onChange={(v) => {
                              setCertificates((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, issuer: v } : item,
                                ),
                              );
                              markDirty();
                            }}
                            placeholder={labels.certificateIssuerPlaceholder}
                            className="text-slate-500 text-xs"
                            defaultFontSizePx="11px"
                            defaultFontFamily={currentFont.family}
                          />
                          <InlineText
                            value={cert.credentialUrl || ""}
                            onChange={(v) => {
                              setCertificates((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, credentialUrl: v }
                                    : item,
                                ),
                              );
                              markDirty();
                            }}
                            placeholder={labels.credentialUrlPlaceholder}
                            className="text-slate-500 text-xs"
                            defaultFontSizePx="11px"
                            defaultFontFamily={currentFont.family}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCertificates((prev) =>
                            prev.filter((_, i) => i !== idx),
                          );
                          markDirty();
                        }}
                        className="absolute right-1.5 top-2 opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-red-500 rounded bg-white print:hidden cursor-pointer"
                        title={labels.removeCertificate}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // 7. GIẢI THƯỞNG
          if (sectionKey === "awards" && visibleSections.awards) {
            return (
              <div key="awards" className="mb-5 group/sec relative">
                <div
                  className="flex items-center justify-between pb-1.5 mb-3 border-b-[1.5px]"
                  style={{ borderColor: currentTheme.color }}
                >
                  <h2
                    className="font-extrabold uppercase tracking-wider"
                    style={{
                      color: currentTheme.color,
                      fontSize: `${0.95 * fontMultiplier}rem`,
                    }}
                  >
                    {sectionLabels.awards}
                  </h2>
                  {renderSectionToolbar("awards", secIdx, () => {
                    setAwards((prev) => [...prev, { name: "", date: "" }]);
                    markDirty();
                  })}
                </div>
                <div className="divide-y divide-slate-200/80">
                  {awards.map((award, idx) => (
                    <div
                      key={idx}
                      data-cv-empty-entry={
                        !hasMeaningfulCvEntry(award) ? "true" : undefined
                      }
                      className="group relative flex items-start gap-6 py-2 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 pr-8"
                    >
                      <div className="w-[132px] shrink-0">
                        <InlineText
                          value={award.date || ""}
                          onChange={(v) => {
                            setAwards((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, date: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.yearPlaceholder}
                          className="text-slate-700 text-xs font-medium"
                          defaultFontSizePx={resolveFontSizePx(
                            0.825 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <InlineText
                          value={award.name || ""}
                          onChange={(v) => {
                            setAwards((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, name: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.awardNamePlaceholder}
                          className="text-slate-900 font-semibold block"
                          style={{ fontSize: `${0.85 * fontMultiplier}rem` }}
                          defaultFontSizePx={resolveFontSizePx(
                            0.85 * fontMultiplier * 16,
                          )}
                          defaultFontFamily={currentFont.family}
                        />
                        <InlineText
                          value={award.issuer || ""}
                          onChange={(v) => {
                            setAwards((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, issuer: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.awardIssuerPlaceholder}
                          className="text-slate-500 text-xs block mt-0.5"
                          defaultFontSizePx="11px"
                          defaultFontFamily={currentFont.family}
                        />
                        <InlineText
                          value={award.description || ""}
                          onChange={(v) => {
                            setAwards((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, description: v } : item,
                              ),
                            );
                            markDirty();
                          }}
                          placeholder={labels.awardDescriptionPlaceholder}
                          className="text-slate-600 text-xs block mt-0.5"
                          defaultFontSizePx="11px"
                          defaultFontFamily={currentFont.family}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAwards((prev) => prev.filter((_, i) => i !== idx));
                          markDirty();
                        }}
                        className="absolute right-1.5 top-2 opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-red-500 rounded bg-white print:hidden cursor-pointer"
                        title={labels.removeAward}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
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
        <span>
          {labels.pageCount}: {pageCount}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
          <Sparkles className="h-3 w-3 text-primary" />
          {labels.createdBy} <b className="text-slate-700">TalentPulse</b> —
          talentpulse.vn
        </span>
      </div>
    </div>
  );
}
