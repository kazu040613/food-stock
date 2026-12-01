/** アイコン(HTML文字列)を表示する */
export default function Ico({ h, className }: { h: string; className?: string }) {
  return <span className={"ico-w" + (className ? " " + className : "")} dangerouslySetInnerHTML={{ __html: h }} />;
}
