import hashlib
import os
import stat
import subprocess
import tempfile
from pathlib import Path

import pytest
from pydantic import ValidationError
from tests.parser_fixtures import docx_content

import talentpulse_ai.modules.cv_analysis.parser as parser_module
from talentpulse_ai.core.config import Settings
from talentpulse_ai.core.exceptions import ServiceError
from talentpulse_ai.modules.cv_analysis.parser import CVParser
from talentpulse_ai.modules.cv_analysis.schemas import MediaType


def test_parser_extracts_sections_from_no_colon_flattened_text_fixture() -> None:
    flattened_text = (
        Path(__file__)
        .resolve()
        .parents[2]
        .joinpath("fixtures")
        .joinpath("flattened_cv.txt")
        .read_text(encoding="utf-8")
    )

    sections, warnings = CVParser._extract_sections(flattened_text)

    assert sections["skills"] == [
        "Python",
        "FastAPI",
        "PostgreSQL",
        "Docker",
        "Communication",
        "teamwork",
    ]
    assert sections["education"] == ["BSc Computer Science, Example University"]
    assert sections["experience"] == ["Backend Engineer at Example Co (2022-2025)"]
    assert sections["certificates"] == ["AWS Certified Developer"]
    assert warnings == ["Some CV content was outside recognized sections."]


def test_parser_ignores_personal_projects_between_stored_sections() -> None:
    structured_text = """\
EDUCATION
BSc Computer Science
Example University
2020-2024
PERSONAL PROJECTS
Project Atlas
Built a synthetic hiring dashboard.
Python, FastAPI, PostgreSQL
Role: Backend contributor
Result: Reduced review time
CERTIFICATES
AWS Certified Developer
"""

    sections, warnings = CVParser._extract_sections(structured_text)

    assert sections == {
        "skills": [],
        "education": ["BSc Computer Science", "Example University", "2020-2024"],
        "experience": [],
        "certificates": ["AWS Certified Developer"],
    }
    assert warnings == ["Some CV content was outside recognized sections."]


def test_parser_ignores_personal_projects_in_inline_heading_text() -> None:
    inline_text = (
        "Education: BSc Synthetic University "
        "Personal Projects: Project Atlas, synthetic dashboard, FastAPI "
        "Certificates: Synthetic Cloud Certificate"
    )

    sections, warnings = CVParser._extract_sections(inline_text)

    assert sections == {
        "skills": [],
        "education": ["BSc Synthetic University"],
        "experience": [],
        "certificates": ["Synthetic Cloud Certificate"],
    }
    assert warnings == ["Some CV content was outside recognized sections."]


SYNTHETIC_PDF = b"%PDF-1.7 synthetic parser fixture"


class SyntheticMediaBox:
    def __init__(self, width: float = 612, height: float = 792) -> None:
        self.width = width
        self.height = height


class SyntheticPdfPage:
    def __init__(
        self,
        text: str,
        *,
        width: float = 612,
        height: float = 792,
    ) -> None:
        self._text = text
        self.mediabox = SyntheticMediaBox(width, height)

    def extract_text(self) -> str:
        return self._text


def install_synthetic_pdf_reader(
    monkeypatch: pytest.MonkeyPatch,
    pages: list[SyntheticPdfPage],
    *,
    encrypted: bool = False,
) -> None:
    class SyntheticPdfReader:
        def __init__(self, *_args: object, **_kwargs: object) -> None:
            self.pages = pages
            self.is_encrypted = encrypted

    monkeypatch.setattr(parser_module, "PdfReader", SyntheticPdfReader)


class FakeProcess:
    def __init__(
        self,
        arguments: list[str],
        *,
        stdout: bytes | None = b"",
        returncode: int = 0,
        timeout: bool = False,
    ) -> None:
        self.arguments = arguments
        self.pid = 99_999_999
        self._returncode = returncode
        self._timeout = timeout
        self._killed = False
        self.wait_timeouts: list[float | None] = []
        self.stdout = None
        if stdout is not None:
            read_fd, write_fd = os.pipe()
            self.stdout = os.fdopen(read_fd, "rb")
            remaining = stdout
            while remaining:
                written = os.write(write_fd, remaining)
                remaining = remaining[written:]
            os.close(write_fd)

    def poll(self) -> int | None:
        if self._timeout and not self._killed:
            return None
        return self._returncode

    def wait(self, timeout: float | None = None) -> int:
        self.wait_timeouts.append(timeout)
        if self._timeout and not self._killed:
            raise subprocess.TimeoutExpired(self.arguments, timeout)
        return self._returncode

    def kill(self) -> None:
        self._killed = True
        self._returncode = -9


class FakePopenRecorder:
    def __init__(
        self,
        ocr_outputs: list[bytes] | None = None,
        *,
        unavailable: bool = False,
        failure_on: str | None = None,
        timeout_on: str | None = None,
    ) -> None:
        self.ocr_outputs = list(ocr_outputs or [])
        self.unavailable = unavailable
        self.failure_on = failure_on
        self.timeout_on = timeout_on
        self.calls: list[list[str]] = []
        self.kwargs: list[dict[str, object]] = []
        self.processes: list[FakeProcess] = []
        self.observed_modes: dict[str, int] = {}

    def __call__(self, arguments: list[str], **kwargs: object) -> FakeProcess:
        command = list(arguments)
        self.calls.append(command)
        self.kwargs.append(kwargs)
        executable = command[0]
        if self.unavailable:
            raise FileNotFoundError("/sensitive/tool/path")
        if executable == "pdftoppm":
            output_stem = Path(command[-1])
            rendered_path = output_stem.with_suffix(".png")
            rendered_path.write_bytes(b"synthetic-image")
            process = FakeProcess(command, stdout=None)
        else:
            image_path = Path(command[1])
            self.observed_modes["directory"] = stat.S_IMODE(image_path.parent.stat().st_mode)
            self.observed_modes["image"] = stat.S_IMODE(image_path.stat().st_mode)
            input_paths = list(image_path.parent.glob("input-*.pdf"))
            if input_paths:
                self.observed_modes["input"] = stat.S_IMODE(input_paths[0].stat().st_mode)
            output = self.ocr_outputs.pop(0) if self.ocr_outputs else b""
            process = FakeProcess(
                command,
                stdout=output,
                returncode=1 if self.failure_on == executable else 0,
                timeout=self.timeout_on == executable,
            )
        self.processes.append(process)
        return process


def enable_ocr(settings: Settings) -> None:
    settings.cv_ocr_enabled = True
    settings.max_pdf_pages = 10


def native_structured_text() -> str:
    return (
        "Profile: Synthetic candidate\n"
        "Skills:\nPython\n"
        "Education:\nBSc Synthetic University\n"
        "Experience:\nBackend Engineer\n"
        "Certificates:\nSynthetic Cloud Certificate"
    )


def ocr_structured_text() -> str:
    return (
        "Skills:\nPython\nFastAPI\n"
        "Education:\nBSc OCR University\n"
        "Experience:\nOCR Engineer\n"
        "Certificates:\nOCR Certificate"
    )


def test_ocr_settings_are_disabled_bounded_and_allowlisted() -> None:
    defaults = Settings(_env_file=None)
    assert defaults.cv_ocr_enabled is False
    assert defaults.cv_ocr_native_text_min_chars == 250
    assert defaults.cv_ocr_max_pages == 5
    assert defaults.cv_ocr_dpi == 200
    assert defaults.cv_ocr_max_stdout_bytes == 1_000_000
    assert defaults.cv_ocr_languages == ("eng", "vie")

    with pytest.raises(ValidationError):
        Settings(_env_file=None, cv_ocr_languages=("fra",))
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cv_ocr_languages=("eng", "vie", "deu"))
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cv_ocr_dpi=149)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cv_ocr_max_pages=11)


def test_ocr_is_not_invoked_for_good_native_parse(monkeypatch, settings) -> None:
    enable_ocr(settings)
    settings.cv_ocr_native_text_min_chars = 50
    pages = [SyntheticPdfPage(native_structured_text())]
    install_synthetic_pdf_reader(monkeypatch, pages)
    recorder = FakePopenRecorder()
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2"
    assert result.skills == ["Python"]
    assert recorder.calls == []


def test_ocr_is_not_triggered_by_missing_sections(monkeypatch, settings) -> None:
    enable_ocr(settings)
    native_text = "Profile " + ("synthetic candidate ") * 30
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder([b"No recognized headings"])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2"
    assert result.extracted_text == native_text.strip()
    assert result.skills == []
    assert recorder.calls == []


@pytest.mark.parametrize("damage", ["�", "\ue000", "\x00", "Ã©", "â€™", "á»‡"])
def test_ocr_replaces_long_corrupt_native_text(monkeypatch, settings, damage) -> None:
    enable_ocr(settings)
    settings.max_extracted_chars = 5_000
    native_text = "Skills:\nPython\nEducation:\n" + damage * 400
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    readable = "Built reliable services using Python and maintained production systems. " * 5
    recorder = FakePopenRecorder([readable.encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.extracted_text == readable.strip()
    assert result.skills == []
    assert result.parser_version == "structured-parser-v2+local-ocr-v1"
    assert any("text quality" in warning for warning in result.warnings)


@pytest.mark.parametrize(
    "text",
    [
        "Phát triển ứng dụng, triển khai hệ thống và phối hợp cùng nhóm kỹ thuật. " * 8,
        "开发可靠的软件系统，与团队合作维护服务并改进产品质量。" * 15,
    ],
)
def test_readable_unicode_without_sections_does_not_trigger_ocr(monkeypatch, settings, text):
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(text)])
    recorder = FakePopenRecorder()
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.extracted_text == text.strip()
    assert recorder.calls == []


def test_longer_corrupt_ocr_with_more_sections_does_not_replace_native(monkeypatch, settings):
    enable_ocr(settings)
    native_text = "Built reliable Python services."
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder([(ocr_structured_text() + "�" * 1000).encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.extracted_text == native_text
    assert result.parser_version == "structured-parser-v2"


@pytest.mark.parametrize("native_text", ["... --- !!! " * 70, "Python" + " \n" * 400])
def test_non_readable_padding_does_not_prevent_ocr(monkeypatch, settings, native_text):
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    readable = "Developed reliable Python services and maintained production applications. " * 4
    recorder = FakePopenRecorder([readable.encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.extracted_text == readable.strip()
    assert result.parser_version == "structured-parser-v2+local-ocr-v1"


def test_ocr_with_fewer_sections_can_improve_readable_text(monkeypatch, settings):
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_structured_text())])
    readable = "Delivered reliable Python services and maintained production applications. " * 4
    recorder = FakePopenRecorder([readable.encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.extracted_text == readable.strip()
    assert result.skills == result.education == result.experience == result.certificates == []
    assert "Some CV content was outside recognized sections." in result.warnings


def test_scanned_pdf_uses_ocr_candidate(monkeypatch, settings) -> None:
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage("")])
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2+local-ocr-v1"
    assert result.extracted_text == CVParser._normalize_text(ocr_structured_text())
    assert result.skills == ["Python", "FastAPI"]
    assert result.content_sha256 == hashlib.sha256(SYNTHETIC_PDF).hexdigest()


def test_ocr_wins_only_when_quality_strictly_improves(monkeypatch, settings) -> None:
    enable_ocr(settings)
    native_text = "Native profile\nSkills:\nNative Python"
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2+local-ocr-v1"
    assert result.extracted_text == CVParser._normalize_text(ocr_structured_text())
    assert "Native profile" not in result.extracted_text


def test_native_candidate_wins_ocr_quality_tie(monkeypatch, settings) -> None:
    enable_ocr(settings)
    native_text = "Native profile\nSkills:\nNative Python"
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder([native_text.encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2"
    assert result.extracted_text == CVParser._normalize_text(native_text)
    assert "OCR Python" not in result.extracted_text


def test_disabled_ocr_keeps_native_empty_behavior(monkeypatch, settings) -> None:
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage("")])
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    with pytest.raises(ServiceError) as error:
        CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert error.value.code == "no_extractable_text"
    assert recorder.calls == []


def test_docx_remains_native_only_when_ocr_enabled(monkeypatch, settings) -> None:
    enable_ocr(settings)
    settings.max_upload_bytes = 100_000
    recorder = FakePopenRecorder()
    monkeypatch.setattr(subprocess, "Popen", recorder)
    content = docx_content([("Skills", "Heading 1"), ("Python", "List Bullet")])

    result = CVParser(settings).parse(content, MediaType.DOCX)

    assert result.parser_version == "structured-parser-v2"
    assert result.skills == ["Python"]
    assert recorder.calls == []


@pytest.mark.parametrize("failure", ["unavailable", "timeout", "nonzero"])
def test_ocr_failure_falls_back_without_sensitive_details(monkeypatch, settings, failure) -> None:
    enable_ocr(settings)
    native_text = "Native text that is usable even without recognized sections."
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder(
        [ocr_structured_text().encode()],
        unavailable=failure == "unavailable",
        timeout_on="tesseract" if failure == "timeout" else None,
        failure_on="tesseract" if failure == "nonzero" else None,
    )
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2"
    assert result.extracted_text == CVParser._normalize_text(native_text)
    assert any("Local OCR" in warning for warning in result.warnings)
    assert "/sensitive/tool/path" not in " ".join(result.warnings)
    assert "synthetic" not in " ".join(result.warnings).lower()


def test_no_native_text_and_unavailable_ocr_returns_retryable_sanitized_error(
    monkeypatch, settings
) -> None:
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage("")])
    recorder = FakePopenRecorder(unavailable=True)
    monkeypatch.setattr(subprocess, "Popen", recorder)

    with pytest.raises(ServiceError) as error:
        CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert error.value.code == "ocr_unavailable"
    assert error.value.status_code == 503
    assert "/sensitive/tool/path" not in str(error.value)
    assert recorder.calls
    assert recorder.calls[0][0] == "pdftoppm"


def test_ocr_page_and_pixel_bounds_are_enforced(monkeypatch, settings) -> None:
    enable_ocr(settings)
    settings.cv_ocr_max_pages = 1
    settings.cv_ocr_max_render_pixels = 10_000_000
    pages = [
        SyntheticPdfPage("", width=612, height=792),
        SyntheticPdfPage("", width=612, height=792),
    ]
    install_synthetic_pdf_reader(monkeypatch, pages)
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2+local-ocr-v1"
    render_calls = [call for call in recorder.calls if call[0] == "pdftoppm"]
    assert len(render_calls) == 1
    assert render_calls[0][render_calls[0].index("-f") + 1] == "1"
    assert any("page count" in warning.lower() for warning in result.warnings)


def test_ocr_pixel_bound_skips_oversized_page_and_processes_safe_page(
    monkeypatch, settings
) -> None:
    enable_ocr(settings)
    settings.cv_ocr_max_render_pixels = 100_000
    pages = [
        SyntheticPdfPage("", width=1_000, height=1_000),
        SyntheticPdfPage("", width=72, height=72),
    ]
    install_synthetic_pdf_reader(monkeypatch, pages)
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    render_calls = [call for call in recorder.calls if call[0] == "pdftoppm"]
    assert len(render_calls) == 1
    assert render_calls[0][render_calls[0].index("-f") + 1] == "2"
    assert any("pixel" in warning.lower() for warning in result.warnings)


def test_ocr_stdout_bound_falls_back_to_native(monkeypatch, settings) -> None:
    enable_ocr(settings)
    settings.cv_ocr_max_stdout_bytes = 1_024
    native_text = "Native text remains available when OCR output is too large."
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder([b"x" * 2_048])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2"
    assert result.extracted_text == CVParser._normalize_text(native_text)
    assert any("Local OCR" in warning for warning in result.warnings)
    assert "x" * 100 not in " ".join(result.warnings)


def test_ocr_commands_are_fixed_and_do_not_include_user_content(monkeypatch, settings) -> None:
    enable_ocr(settings)
    settings.cv_ocr_languages = ("eng", "vie")
    native_text = "Profile --dangerous; Skills are described in arbitrary prose."
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage(native_text)])
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    render, recognize = recorder.calls
    assert render[0] == "pdftoppm"
    assert recognize[0] == "tesseract"
    assert recognize[recognize.index("-l") + 1] == "eng+vie"
    assert recognize[recognize.index("--oem") + 1] == "1"
    assert recognize[recognize.index("--psm") + 1] == "3"
    assert all("dangerous" not in argument for argument in render + recognize)
    assert all("Skills are described" not in argument for argument in render + recognize)
    for kwargs in recorder.kwargs:
        assert kwargs["shell"] is False
        assert kwargs["stderr"] is subprocess.DEVNULL
        assert kwargs["stdin"] is subprocess.DEVNULL


def test_ocr_temp_files_are_private_and_cleaned_up(monkeypatch, settings, tmp_path) -> None:
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage("")])
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))

    result = CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert result.parser_version == "structured-parser-v2+local-ocr-v1"
    assert recorder.observed_modes == {"directory": 0o700, "image": 0o600, "input": 0o600}
    assert list(tmp_path.iterdir()) == []


def test_encrypted_pdf_is_rejected_before_ocr(monkeypatch, settings) -> None:
    enable_ocr(settings)
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage("")], encrypted=True)
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    with pytest.raises(ServiceError) as error:
        CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert error.value.code == "encrypted_file"
    assert recorder.calls == []


def test_invalid_pdf_is_rejected_before_ocr(monkeypatch, settings) -> None:
    enable_ocr(settings)

    class InvalidPdfReader:
        def __init__(self, *_args: object, **_kwargs: object) -> None:
            raise ValueError("sensitive PDF parser details")

    monkeypatch.setattr(parser_module, "PdfReader", InvalidPdfReader)
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    with pytest.raises(ServiceError) as error:
        CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert error.value.code == "parse_failed"
    assert "sensitive PDF parser details" not in str(error.value)
    assert recorder.calls == []


def test_ocr_timeout_is_capped_by_total_budget(monkeypatch, settings) -> None:
    enable_ocr(settings)
    settings.cv_ocr_total_timeout_seconds = 5.0
    settings.cv_ocr_render_timeout_seconds = 30.0
    settings.cv_ocr_recognize_timeout_seconds = 30.0
    install_synthetic_pdf_reader(monkeypatch, [SyntheticPdfPage("Native text")])
    recorder = FakePopenRecorder([ocr_structured_text().encode()])
    monkeypatch.setattr(subprocess, "Popen", recorder)

    CVParser(settings).parse(SYNTHETIC_PDF, MediaType.PDF)

    assert all(
        timeout is None or timeout <= settings.cv_ocr_total_timeout_seconds
        for process in recorder.processes
        for timeout in process.wait_timeouts
    )
