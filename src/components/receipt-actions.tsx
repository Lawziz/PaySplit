"use client";

import { buildReceiptSvg, type ReceiptImageData } from "@/lib/receipt-image";

export function ReceiptActions({ receipt }: { receipt: ReceiptImageData }) {
  function downloadReceipt() {
    const svg = buildReceiptSvg(receipt);
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const svgUrl = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const scale = 2; // 2x scale keeps text sharp on high-DPI screens
      const canvas = document.createElement("canvas");
      canvas.width = (img.width || 800) * scale;
      canvas.height = (img.height || 1000) * scale;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(svgUrl);

      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pngUrl = URL.createObjectURL(pngBlob);
        const anchor = document.createElement("a");
        anchor.href = pngUrl;
        anchor.download = `paysplit-receipt-${receipt.reference.replace(/[^a-zA-Z0-9_-]/g, "_")}.png`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
      }, "image/png");
    };

    img.src = svgUrl;
  }

  return (
    <div className="receipt-print-hide flex flex-wrap gap-3">
      <button type="button" onClick={downloadReceipt} className="btn-secondary">
        Download receipt as image
      </button>
      <button type="button" onClick={() => window.print()} className="btn-primary">
        Print / Save as PDF
      </button>
    </div>
  );
}