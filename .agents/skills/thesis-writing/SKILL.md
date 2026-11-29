---
name: thesis-writing
description: Standards, structure, and Vietnamese academic writing guidelines for IT graduation theses and capstone reports. Enforces the 3-chapter layout, codebase-grounded accuracy, and anti-AI writing rules.
---

# Graduation thesis writing skill

This skill defines the structure, academic tone, and verification workflow for writing Vietnamese graduation theses (Đồ án tốt nghiệp / Khóa luận tốt nghiệp) in software engineering and computer science.

Every section written under this skill must also comply with [anti-ai-writing](file:///.agents/skills/anti-ai-writing/SKILL.md) and [graphify](file:///.agents/skills/graphify/SKILL.md).

## 1. Core writing principles

1. **Ground every technical claim in verified artifacts**:
   - Before writing about architecture, database tables, endpoints, or algorithms, inspect `mo-ta.md`, `FEATURES.md`, `package.json`, migrations, and source files via Graphify (`graphify query`, `graphify explain`, `graphify path`).
   - Do not invent metrics, latency numbers, user counts, or unimplemented features. If an evaluation metric has not been measured yet, leave a clear placeholder such as `[Chèn số liệu đo thực tế]`.
2. **Write objective, direct academic Vietnamese**:
   - Use third-person or neutral academic phrasing: "đồ án", "hệ thống", "nhóm thực hiện", "báo cáo". Avoid first-person conversational filler and chatbot meta-talk.
   - Keep standard English technical terms when commonly used in Vietnamese IT reports (*backend*, *frontend*, *database*, *use case*, *embedding*, *vector*, *pipeline*, *webhook*, *index*) rather than forcing awkward literal translations. Explain an acronym on first mention (for example: `Retrieval-Augmented Generation (RAG)`).
3. **Eliminate AI clichés and synthetic cadence**:
   - Never use banned Vietnamese AI phrases: *minh chứng cho, bức tranh toàn cảnh, đóng vai trò then chốt, thúc đẩy, sâu sắc, cảnh quan, tinh tế, đan xen, không ngừng phát triển, mang tính cách mạng, giải pháp đột phá, liền mạch, nâng tầm, mở ra kỷ nguyên mới, cầu nối vững chắc, đóng vai trò là*.
   - Never append trailing commentary clauses (`..., qua đó khẳng định...`, `..., giúp nâng cao trải nghiệm...`, `..., góp phần tối ưu hóa...`). State the direct technical effect or stop the sentence.
   - Avoid negative parallelisms (*không chỉ... mà còn...*, *không đơn thuần là... mà là...*) and forced adjective triplets (*nhanh chóng, chính xác và hiệu quả*).
   - Use direct copulas (*là*, *có*, *gồm*, *sử dụng*).
   - Vary sentence length naturally and stop when the explanation ends. Do not pad sections with speculative "Triển vọng tương lai" clichés unless a future work subsection is explicitly required and grounded in real next steps.
4. **Formatting discipline**:
   - Use sentence case for headings (`Chương 1: Giới thiệu hệ thống...`, not Title Case).
   - Use cohesive prose paragraphs in narrative sections (Mở đầu, Chương 1 overview, transitions between diagrams). Reserve bullet lists and tables for requirements, technology comparisons, actor lists, entity schemas, and API contracts.
   - Never use emojis in headings, bullets, or diagrams.
   - Avoid space-padded em dashes (` — `) for dramatic pauses; use commas, colons, or parentheses instead.

## 2. Standard thesis structure

Follow this fixed layout across reports, changing only the domain and technical content to match the project:

- **Mở đầu**: Problem context in practice, core goal and scope of the thesis, and a concise overview of Chapters 1 to 3.
- **Chương 1: Giới thiệu [Tên đề tài / hệ thống]**: Context analysis, survey and comparison of existing solutions, necessity of the system, objectives, scope, and technology selection.
- **Chương 2: Phân tích và thiết kế hệ thống**: Overall architecture and runtime flows, business and non-functional requirements, actors and Use Case design, entity/class design, database design, and detailed module design.
- **Chương 3: Xây dựng và triển khai hệ thống**: Implemented tech stack (consistent with Chapter 1) and codebase organization, feature realization and testing, deployment to the Internet, and observed results checked against Chapter 2 design.

Detailed section templates and checklists live in [CHAPTER-GUIDE.md](file:///.agents/skills/thesis-writing/CHAPTER-GUIDE.md). Before-and-after Vietnamese examples live in [EXAMPLES.md](file:///.agents/skills/thesis-writing/EXAMPLES.md).

## 3. Workflow before writing any chapter

1. **Map scope**: Confirm which section (Mở đầu, Chương 1, 2, or 3) is being drafted and read `mo-ta.md` plus `FEATURES.md` to align terminology.
2. **Inspect codebase with Graphify**: Run `graphify query` or `graphify explain` for the modules involved in that chapter. Read exact entity files, controllers, or `docker-compose.yml` only where schema or deployment details are needed.
3. **Draft with cohesive flow**: Write clear topic sentences, connect each section back to the previous chapter's decisions (Chapter 2 realizes Chapter 1's requirements; Chapter 3 implements Chapter 2's design using Chapter 1's stack).
4. **Run the anti-AI and accuracy audit**:
   - Check every paragraph against the banned vocabulary list in [VOCABULARY.md](file:///.agents/skills/anti-ai-writing/VOCABULARY.md).
   - Verify all table names, module names, library versions, and weights match the actual repository.
   - Confirm no `không chỉ... mà còn...`, no `đóng vai trò là`, no trailing commentary clauses, and no emojis remain.
