using LegalRequestForm.Services;
using Microsoft.AspNetCore.Mvc;

namespace LegalRequestForm.Controllers;

[ApiController]
[Route("api/[controller]")]
[Produces("application/json")]
public class DocumentController : ControllerBase
{
    private readonly IPdfProcessingService _pdfService;
    private readonly ILogger<DocumentController> _logger;

    public DocumentController(IPdfProcessingService pdfService, ILogger<DocumentController> logger)
    {
        _pdfService = pdfService ?? throw new ArgumentNullException(nameof(pdfService));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    [HttpPost("render-pages")]
    [RequestSizeLimit(100 * 1024 * 1024)]
    [ProducesResponseType(typeof(RenderResultDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> RenderPages(
        [FromForm] IFormFile? file,
        [FromForm] bool shiftContent = false,
        [FromForm] double headerShift = 135.0,
        [FromForm] int targetPageIndex = 0,
        [FromForm] bool shiftAllPages = false,
        CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new RenderResultDto
            {
                Success = false,
                ErrorMessage = "يرجى اختيار ملف PDF صالح."
            });
        }

        if (!file.FileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) && file.ContentType != "application/pdf")
        {
            return BadRequest(new RenderResultDto
            {
                Success = false,
                ErrorMessage = "الملف المرفوع ليس ملف PDF صالح."
            });
        }

        try
        {
            await using var stream = file.OpenReadStream();
            var result = await _pdfService.RenderPagesAsync(stream, shiftContent, headerShift, targetPageIndex, shiftAllPages, cancellationToken);

            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }
        catch (OperationCanceledException)
        {
            _logger.LogInformation("RenderPages request was cancelled by the client.");
            return StatusCode(StatusCodes.Status499ClientClosedRequest, new { success = false, errorMessage = "تم إلغاء الطلب." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error rendering PDF pages for file: {FileName}", file.FileName);
            return StatusCode(StatusCodes.Status500InternalServerError, new RenderResultDto
            {
                Success = false,
                ErrorMessage = $"حدث خطأ غير متوقع أثناء معالجة المستند: {ex.Message}"
            });
        }
    }

    [HttpPost("stamp-barcode")]
    [RequestSizeLimit(100 * 1024 * 1024)]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> StampBarcode(
        [FromForm] IFormFile? file,
        [FromForm] string? stickerBase64,
        [FromForm] int pageIndex = 0,
        [FromForm] bool allPages = true,
        [FromForm] double x = 20,
        [FromForm] double y = 20,
        [FromForm] double width = 210,
        [FromForm] double height = 135,
        [FromForm] bool shiftContent = false,
        [FromForm] double headerShift = 135.0,
        [FromForm] string? signatureBase64 = null,
        [FromForm] bool hasSignature = false,
        [FromForm] double sigX = 25,
        [FromForm] double sigY = 700,
        [FromForm] double sigWidth = 200,
        [FromForm] double sigHeight = 110,
        [FromForm] string? pagePositionsJson = null,
        CancellationToken cancellationToken = default)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { success = false, errorMessage = "يرجى إرفاق ملف PDF الأصلي." });
        }

        if (string.IsNullOrWhiteSpace(stickerBase64))
        {
            return BadRequest(new { success = false, errorMessage = "بيانات صورة الملصق مفقودة." });
        }

        byte[] stickerBytes;
        try
        {
            string cleanBase64 = stickerBase64;
            int commaIndex = cleanBase64.IndexOf(',');
            if (commaIndex >= 0)
            {
                cleanBase64 = cleanBase64.Substring(commaIndex + 1);
            }
            stickerBytes = Convert.FromBase64String(cleanBase64);
        }
        catch (FormatException)
        {
            return BadRequest(new { success = false, errorMessage = "صيغة صورة الملصق (Base64) غير صالحة." });
        }

        byte[]? signatureBytes = null;
        if (hasSignature && !string.IsNullOrWhiteSpace(signatureBase64))
        {
            try
            {
                string cleanSig = signatureBase64;
                int sigComma = cleanSig.IndexOf(',');
                if (sigComma >= 0)
                {
                    cleanSig = cleanSig.Substring(sigComma + 1);
                }
                signatureBytes = Convert.FromBase64String(cleanSig);
            }
            catch (FormatException)
            {
                _logger.LogWarning("Invalid signature Base64 string format.");
                hasSignature = false;
            }
        }

        try
        {
            await using var pdfStream = file.OpenReadStream();
            byte[] stampedPdf = await _pdfService.StampBarcodeAsync(
                pdfStream,
                stickerBytes,
                pageIndex,
                allPages,
                x,
                y,
                width,
                height,
                shiftContent,
                headerShift,
                signatureBytes,
                hasSignature,
                sigX,
                sigY,
                sigWidth,
                sigHeight,
                pagePositionsJson,
                cancellationToken);

            string originalName = Path.GetFileNameWithoutExtension(file.FileName);
            string downloadName = $"{originalName}_stamped.pdf";

            return File(stampedPdf, "application/pdf", downloadName);
        }
        catch (OperationCanceledException)
        {
            _logger.LogInformation("StampBarcode request was cancelled by the client.");
            return StatusCode(StatusCodes.Status499ClientClosedRequest, new { success = false, errorMessage = "تم إلغاء الطلب." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error stamping barcode onto PDF file: {FileName}", file.FileName);
            return StatusCode(StatusCodes.Status500InternalServerError, new
            {
                success = false,
                errorMessage = $"حدث خطأ أثناء تثبيت الملصق على الـ PDF: {ex.Message}"
            });
        }
    }
}
