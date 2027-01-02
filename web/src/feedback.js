// Feedback goes to public GitHub issues. Nothing is sent from here: a link opens a form for the person to read and send.

const ISSUES = "https://github.com/felipebossolani/pagefang/issues/new";

/** What the form starts with. Never a file name, a size or anything from the document. */
export const feedbackDetails = ({ version, language, tool, code }) =>
  [`PageFang ${version}`, language, tool, code].filter(Boolean).join(" · ");

/** `template` is "problem" or "idea". */
export const issueUrl = (template, details) => `${ISSUES}?${new URLSearchParams({ template: `${template}.yml`, details })}`;
