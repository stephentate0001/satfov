// Opens the club's observation form with the target and time filled in.
const FORM = 'https://barrieastronomy.ca/observations/'
const pad = (n) => String(n).padStart(2, '0')

export default function LogButton({ label, when }) {
  // The session's start, or now if that is still to come: you log what you saw.
  const t = new Date(Math.min(when.getTime(), Date.now()))
  const local = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`
  const query = new URLSearchParams({ obs_target: label, obs_when: local })
  return <a className="sat-btn log-btn" href={`${FORM}?${query}`} target="_blank" rel="noreferrer">Log this observation →</a>
}
