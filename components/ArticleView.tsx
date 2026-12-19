import Link from 'next/link'
import Image from 'next/image'
import Icon from '@/components/ui/Icon'
import { categoryLabel } from '@/lib/content/categories'
import s from './article-view.module.css'

type ArticleViewProps = {
  title: string
  category: string | null
  dateLabel: string
  featuredImageUrl: string | null
  featuredImageAlt: string | null
  bodyHtml: string
  matchId: string | null
}

/** One story (redesign §5.6): a 720px text column, 18px body text, the cover with its alt text. */
export default function ArticleView({ title, category, dateLabel, featuredImageUrl, featuredImageAlt, bodyHtml, matchId }: ArticleViewProps) {
  return (
    <article className={s.article}>
      <Link href="/news" className={s.back}><Icon name="chevron-left" size={16} /> News</Link>
        <p className={s.kicker}>
          {category && <span>{categoryLabel(category)}</span>}
          {category && <span aria-hidden="true"> · </span>}
          <span>{dateLabel}</span>
        </p>
        <h1 className={s.title}>{title}</h1>
        {featuredImageUrl && (
          <Image src={featuredImageUrl} alt={featuredImageAlt ?? title} width={1440} height={810} className={s.cover} priority />
        )}
        <div className={s.body} dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        {matchId && <Link href={`/matches/${matchId}`} className={s.matchLink}>View full scorecard</Link>}
    </article>
  )
}
