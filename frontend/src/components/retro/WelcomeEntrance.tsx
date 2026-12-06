type WelcomeEntranceProps = {
  isEntering: boolean
}

export default function WelcomeEntrance({ isEntering }: WelcomeEntranceProps) {
  return (
    <svg
      className={`kc-entrance${isEntering ? ' kc-entrance-entering' : ''}`}
      viewBox="0 0 440 320"
      role="img"
      aria-label="通往未记录之地的异界入口"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        className="kc-entrance-shadow"
        d="M66 303 92 44l128-22 130 23 25 258Z"
      />
      <path
        className="kc-entrance-frame"
        d="m81 299 13-244 7-5 116-17 116 18 13 249-6 4-253-1Z"
      />
      <path
        className="kc-entrance-inner-frame"
        d="m106 288 8-217 106-15 105 16 8 217-7 3-213-1Z"
      />
      <path
        className="kc-entrance-portal"
        d="m121 286 7-204 92-13 91 14 7 204Z"
      />
      <path
        className="kc-entrance-road"
        d="m151 289 51-119 18-21 20 1 19 21 51 119Z"
      />
      <path className="kc-entrance-road-line" d="m220 169 1 3 2 3-2 3" />
      <path className="kc-entrance-tick" d="m48 108 15-2m-13 8 10-1m318-14-14-1m15 8-9-1M55 223l18-1m-15 8 11-1m285-13 17 2m-13 7 10 1" />
      <path className="kc-entrance-ground" d="M59 300h322" />
    </svg>
  )
}
