import Foundation
import PDFKit

guard CommandLine.arguments.count == 2,
      let pdf = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])),
      pdf.pageCount > 0 else {
    FileHandle.standardError.write(Data("Usage: swift scripts/read-inventory-cards.swift INPUT.pdf\n".utf8))
    exit(1)
}

let pages = (0..<pdf.pageCount).map { pdf.page(at: $0)?.string ?? "" }
guard pages.allSatisfy({ !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) else {
    FileHandle.standardError.write(Data("A card page has no extractable text. Review the original export before updating inventory.\n".utf8))
    exit(1)
}

let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .withoutEscapingSlashes]
FileHandle.standardOutput.write(try encoder.encode(pages))
