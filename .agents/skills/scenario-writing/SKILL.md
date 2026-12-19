---
name: scenario-writing
description: Write, revise, and verify numbered Vietnamese functional scenarios for TalentPulse using repository evidence. Use for requests to write a technical scenario, split Client and Server, document a success path, or add missing DTO, database, or return steps before drawing a sequence diagram.
---

# Functional scenario writing

Use this skill for scenario Markdown, not for diagram generation or test scripts. Use the user's sample first, otherwise follow [docs/scenario.example.md](../../../docs/scenario.example.md). Follow [anti-ai-writing](../anti-ai-writing/SKILL.md) for prose. Load [visual-paradigm-sequence](../visual-paradigm-sequence/SKILL.md) only when the task also calls for a Visual Paradigm diagram.

## Establish scope and evidence

1. Identify the actor, trigger, prerequisites, chosen path, and observable result. If the user requests a single success path, list prerequisites outside the numbered flow and omit alternative, optional, and error branches. Do not assume every request needs both Client and Server; honor the requested scope.
2. Use [Graphify](../graphify/SKILL.md) to locate the flow, then verify it in the owning source and relevant tests. Use an existing Detailed Class diagram to align participant names, not to infer execution order. Check UI handlers, API clients, controllers, services, DTOs, schemas, repository calls, and workers as applicable. Flag discrepancies rather than inventing calls, types, or endpoints.
3. When revising an existing scenario, preserve its format and unaffected steps. Use the requested path; for a new Visual Paradigm module scenario without a specified path, use `docs/vp/module-<name>/scenario-<workflow>.md`. Do not rewrite application code, other scenarios, or diagram artifacts on a scenario-only request.
4. A functional `JOB_SEARCH` success path need not list every shared-runtime operation. Honor explicit exclusions such as a `Company` read for `jobSourceVersion`, CV matching, or other unrelated internals. Briefly explain the chosen abstraction outside numbered steps, without claiming the source changed. Keep the included operations and their data dependencies accurate.
5. Preserve user-supplied steps verbatim. For a wording-only revision, keep every step's count, order, numbering, and semantics; do not insert or remove steps. Keep a protected first N steps and the Client section unchanged during a Server-only rewrite. Resolve conflicts with later corrections only within the user's explicit authorization; preserve prior versions when requested.

## Write sequence-ready steps

- Write in Vietnamese, using `1.`, `2.`, and so on. Give each call, internal action, and return its own numbered step. Include the sender, receiver, actual method, and relevant data or result. Keep symbol names exact, including `.tsx` for UI components.
- Use short, explicit sentences naming the actor, method, receiver, or returned result. Follow the user's wording rather than replacing it with long implementation commentary. Put modeling caveats and actual validation mechanisms in the preamble when simplified packaging prose is requested.
- For a split scenario, number `Kịch bản Client` and `Kịch bản Server` independently from 1. The Client view shows the actor, UI, API and data objects, with `Server` as the backend boundary. The Server view starts HTTP calls at `Client` and expands the internal processing. Match the method, path, order, status code, and payload meaning of each exchange across the two views.
- Separate accepting a queued request, dispatching the job asynchronously, and completing it. `HTTP 202 Accepted` means accepted for processing. If the scenario only includes the poll that receives the completed result, say so; do not imply the earlier polls never occur. Separate a draft from the final write after user approval when the code requires approval.
- Use field names and synthetic values, not real CV content, credentials, or private provider payloads.

Preferred wording example (the entity excerpt below is separate, not a continuation of this controller flow):

1. Client gọi tới phương thức send() của CandidateAssistantController.
2. CandidateAssistantController thực hiện phương thức send() xử lý lượt gửi của người dùng.
3. CandidateAssistantController chuyển dữ liệu đầu vào sang SendAiChatMessageDto.
4. SendAiChatMessageDto đóng gói dữ liệu.
5. SendAiChatMessageDto trả dữ liệu hợp lệ cho CandidateAssistantController.send().

Use “dữ liệu hợp lệ” only when the actual validation is established in the source and explained in the preamble; packaging alone does not validate input.

## Expand DTO and database interactions

**DTO or schema:** Write three steps: the caller sends data to the named DTO/schema; the DTO lifeline explicitly packages, reads, or validates named fields; the result returns to the caller. Do not combine the middle step with the send or return. For TypeScript interfaces, the middle step is a modeling self-message, not a runtime constructor or method. When actual validation occurs, name the responsible mechanism, such as NestJS `ValidationPipe` or Pydantic.

**Database read:** If the DTO depends on stored data, show the lookup first: the service queries through the repository, TypeORM maps the row to the named entity, and the mapped entity returns to the service. Then describe DTO packaging. Keep ownership, transaction, or locking constraints when relevant. Check nested service reads and reads after writes. A TypeORM `update()` returns a write result, not a hydrated entity; include a re-read only if the code performs one.

When the user models or requests an explicit `TypeORMRepository`, name it consistently: service calls repository; repository executes its method as a self-message; repository requests entity packaging/hydration when applicable; entity processes and returns to repository; repository returns to service. This lifeline abstracts injected/per-transaction repositories, not a new source class. An entity interaction excerpt is:

1. TypeORMRepository gọi AiChatSession để đóng gói dữ liệu.
2. AiChatSession thực hiện đóng gói dữ liệu.
3. AiChatSession trả đối tượng cho TypeORMRepository.

These packaging steps are modeling conventions, not invented constructors or entity methods. `create()` constructs without saving; `save()` persists. Null lookups, counts, and write results do not require phantom entity hydration. Check the actual return type before adding mapping steps.

Example excerpt (AI CV workflow, preparing the queue payload after reserving the CV):

1. OnlineCVsService gọi save() qua repository của OnlineCV để lưu bản ghi CV tạm.
2. Repository trả đối tượng OnlineCV đã lưu, gồm mã CV, cho OnlineCVsService.
3. OnlineCVsService chuyển mã CV, mã tác vụ và thông tin nguồn sang CvGenerationJobData.
4. CvGenerationJobData thực hiện đóng gói dữ liệu tác vụ từ hồ sơ nghề nghiệp.
5. CvGenerationJobData trả dữ liệu đã đóng gói cho OnlineCVsService.

For a query instead of `save()`, the entity mapping step goes between the call and the return. For example, in CV approval, show `findOne()` with the write lock, TypeORM mapping the locked row to `OnlineCV`, then the return of `OnlineCV` to `OnlineCVsService` before comparing draft metadata.

## Check before handoff

- Confirm contiguous numbering in each section, matching HTTP exchanges, and the requested branch scope.
- When paired with a diagram, use single-level `1..N` numbering in visual top-down order, never dotted numbering. Synchronize the full scenario or only the requested prefix; a prose-only edit does not regenerate XML/PNG. Preserve supplied wording and protected steps exactly.
- Check that each DTO has an explicit processing step and each relevant read returns a mapped entity before any dependent packaging. Check that write results are not mistaken for entities.
- Read the flow from trigger to outcome. Every input must already be available when used, and each step must map to one sequence message without inventing runtime behavior.
- Check explicit interparticipant call/return pairs and caller/callee ownership. Self-method completion is implicit after downstream returns, not an extra dashed self-return step. Do not add steps merely to close an activation scope.
