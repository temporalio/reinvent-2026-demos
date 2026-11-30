/** The document and every same-origin iframe document reachable from it. */
export function sameOriginDocuments(root:Document):Set<Document> {
  const reachable=new Set<Document>()
  function visit(doc:Document) {
    if(reachable.has(doc))return
    reachable.add(doc)
    for(const frame of doc.querySelectorAll('iframe')) {
      try {if(frame.contentDocument)visit(frame.contentDocument)} catch {/* Cross-origin frames do not expose their documents. */}
    }
  }
  visit(root)
  return reachable
}
