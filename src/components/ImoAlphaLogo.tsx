interface ImoAlphaLogoProps {
  size?: number;
  withFrame?: boolean;
  className?: string;
}

export function ImoAlphaLogo({ size = 48, withFrame = true, className = '' }: ImoAlphaLogoProps) {
  const uid = `imo-alpha-${size}-${withFrame ? 'f' : 'n'}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1000 1000"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="imo alpha logo"
      role="img"
    >
      <defs>
        <linearGradient id={`${uid}-blue`} x1="505" y1="145" x2="505" y2="855" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#296BE8" />
          <stop offset="100%" stopColor="#1E56CC" />
        </linearGradient>
        <linearGradient id={`${uid}-green`} x1="540" y1="145" x2="875" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#33B052" />
          <stop offset="100%" stopColor="#279A43" />
        </linearGradient>
        <clipPath id={`${uid}-clip`}>
          <path d="M248 150H762C816.124 150 860 193.876 860 248V752C860 806.124 816.124 850 762 850H376C341 850 315 841 290 822L152 868C139 872 128 860 135 848L186 756C163 722 150 680 150 634V248C150 193.876 193.876 150 248 150Z" />
        </clipPath>
      </defs>

      {withFrame && (
        <path
          d="M500 32C782 32 958 188 958 500C958 802 802 958 500 958C198 958 42 802 42 500C42 188 218 32 500 32Z"
          fill="#FFFFFF"
          stroke="#E2E8F0"
          strokeWidth="12"
        />
      )}

      <g transform={withFrame ? 'translate(500 500) scale(0.84) translate(-500 -500)' : undefined}>
        <path
          d="M248 150H762C816.124 150 860 193.876 860 248V752C860 806.124 816.124 850 762 850H376C341 850 315 841 290 822L152 868C139 872 128 860 135 848L186 756C163 722 150 680 150 634V248C150 193.876 193.876 150 248 150Z"
          fill={`url(#${uid}-blue)`}
        />

        <g clipPath={`url(#${uid}-clip)`}>
          <polygon
            points="498,150 676,150 860,334 860,512"
            fill="#0A2866"
            opacity="0.22"
            transform="translate(-4, 10)"
          />
        </g>

        <polygon points="502,150 676,150 872,346 872,520" fill={`url(#${uid}-green)`} />
        <polygon points="860,520 872,520 860,532" fill="#186E2C" />

        <g transform="translate(724, 290) rotate(45)">
          <text
            x="0"
            y="4"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, Liberation Sans, system-ui, sans-serif"
            fontSize="88"
            fontWeight="700"
            letterSpacing="-1"
          >
            alpha
          </text>
        </g>

        <g fill="#FFFFFF">
          <rect x="254" y="384" width="46" height="46" rx="8" />
          <rect x="254" y="454" width="46" height="172" rx="6" />
          <path d="M330 454H374V479C385 460 403 450 424 450C446 450 462 460 470 478C480 459 499 450 521 450C548 450 558 470 558 518V626H514V527C514 503 505 492 489 492C473 492 466 503 466 527V626H422V527C422 503 414 492 398 492C382 492 374 503 374 527V626H330V454Z" />
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M670 450C721 450 756 488 756 540C756 592 721 630 670 630C619 630 584 592 584 540C584 488 619 450 670 450ZM670 492C643 492 628 512 628 540C628 568 643 588 670 588C697 588 712 568 712 540C712 512 697 492 670 492Z"
          />
        </g>
      </g>
    </svg>
  );
}
