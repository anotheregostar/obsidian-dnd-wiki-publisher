import { QuartzComponent, QuartzComponentConstructor } from "../quartz/components/types"
// @ts-ignore bundled by Quartz as text
import script from "./carousel.inline.js"
import styles from "./publisher.scss"
export default (() => {
 const component:QuartzComponent=()=>null
 component.afterDOMLoaded=script
 component.css=styles
 return component
}) satisfies QuartzComponentConstructor

