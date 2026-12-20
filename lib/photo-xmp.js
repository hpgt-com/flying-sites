// XMP med fotograf og lisens for bildene av flystedene. Uten Node-moduler, så redigeringsappen (workers/editor) kan
// bruke den samme teksten som `npm run images` (lib/photo-credit.js).

function xmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Opphavsrett med lisens, f.eks. «© Kristoffer D. Hofstad | Hofstad.NET | @krishofs · CC BY-NC 4.0».
export function copyrightWithLicense(credit) {
  return credit.copyright.includes(credit.license) ? credit.copyright : `${credit.copyright} · ${credit.license}`;
}

// XMP for sharp withXmp(): fotograf, rettigheter, lenke til lisensen og nettsted, i feltene Lightroom og
// Creative Commons bruker.
export function xmpFor(credit) {
  const e = xmlEscape;
  return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"
    xmlns:cc="http://creativecommons.org/ns#"
    xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/"
    xmpRights:Marked="True"
    xmpRights:WebStatement="${e(credit.licenseUrl)}">
   <dc:creator><rdf:Seq><rdf:li>${e(credit.creator)}</rdf:li></rdf:Seq></dc:creator>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${e(copyrightWithLicense(credit))}</rdf:li></rdf:Alt></dc:rights>
   <cc:license rdf:resource="${e(credit.licenseUrl)}"/>${credit.url ? `
   <Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource"><Iptc4xmpCore:CiUrlWork>${e(credit.url)}</Iptc4xmpCore:CiUrlWork></Iptc4xmpCore:CreatorContactInfo>` : ""}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}
