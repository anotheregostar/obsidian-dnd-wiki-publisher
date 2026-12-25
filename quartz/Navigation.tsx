import { QuartzComponentConstructor } from "../quartz/components/types"
export default (() => ({allFiles}) => <nav class="publisher-navigation" aria-label="Wiki pages">
 <details open><summary>Pages</summary><ul>
 {allFiles.filter(f=>f.slug!=="index").sort((a,b)=>a.slug!<b.slug!?-1:1).map(f=>
  <li><a class="internal" href={"./"+f.slug}>{f.frontmatter?.title}</a></li>)}
 </ul></details>
</nav>) satisfies QuartzComponentConstructor

