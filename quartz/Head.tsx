import { createHash } from "node:crypto"
import { QuartzComponentConstructor } from "../quartz/components/types"
import { CSSResourceToStyleElement, JSResourceToScriptElement } from "../quartz/util/resources"

// Quartz's one fixed index-fetch bootstrap is hash-authorized; no arbitrary inline script.
export default (() => ({fileData,externalResources}) => {
 const {css,js}=externalResources
 const hashes=js.filter(r=>r.contentType==="inline").map(r=>
  "'sha256-"+createHash("sha256").update(r.contentType==="inline"?r.script:"").digest("base64")+"'")
 const csp="default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' "+hashes.join(" ")+"; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"
 return <head>
  <meta charSet="utf-8"/>
  <meta http-equiv="Content-Security-Policy" content={csp}/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="generator" content="Quartz"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>{fileData.frontmatter?.title}</title>
  {css.map(r=>CSSResourceToStyleElement(r,true))}
  {js.filter(r=>r.loadTime==="beforeDOMReady").map(r=>JSResourceToScriptElement(r,true))}
 </head>
}) satisfies QuartzComponentConstructor

