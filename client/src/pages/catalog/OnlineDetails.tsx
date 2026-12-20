import { Anchor, Group, Rating, Spoiler, Stack, Text } from '@mantine/core'
import { IconExternalLink } from '@tabler/icons-react'
import { formatRating } from '../../catalog/metadata'
import { SOURCE_LABEL, type OnlineMetadata } from '../../catalog/types'
import { formatDate } from '../../lib/format'
import { Cover } from './OnlineLookup'
import classes from './OnlineLookup.module.css'

/**
 * FR-26, NFR-28: synopsis, cover and rating of a media item with the source of the data and a link to the item's
 * page on the source web site.
 */
export function OnlineDetails({ metadata, title }: { metadata: OnlineMetadata; title: string }) {
  const service = SOURCE_LABEL[metadata.source]
  const rating = formatRating(metadata.averageRating, metadata.ratingScale, metadata.ratingCount)
  return (
    <Group align="flex-start" gap="md" wrap="nowrap" data-testid="online-details">
      {metadata.coverImage && <Cover src={metadata.coverImage} size={96} alt={`Cover of ${title}`} />}
      <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
        {rating && (
          <Group gap="xs" data-testid="rating">
            {metadata.ratingScale === 5 && metadata.averageRating != null && (
              <Rating value={metadata.averageRating} fractions={2} readOnly size="sm" />
            )}
            <Text size="sm" fw={600}>
              {rating}
            </Text>
            <Text size="xs" c="dimmed">
              on {metadata.source === 'OMDB' ? 'IMDb' : service}
            </Text>
          </Group>
        )}
        {metadata.synopsis && (
          <Spoiler maxHeight={110} showLabel="Show more" hideLabel="Show less">
            <Text size="sm" className={classes.plain} data-testid="synopsis">
              {metadata.synopsis}
            </Text>
          </Spoiler>
        )}
        <Text size="xs" c="dimmed">
          Source: {service}
          {metadata.retrievedOn && `, retrieved on ${formatDate(`${metadata.retrievedOn}T12:00:00`)}`}
          {metadata.sourceLink && (
            <>
              {' · '}
              <Anchor href={metadata.sourceLink} target="_blank" rel="noopener noreferrer" size="xs">
                View on {metadata.source === 'OMDB' ? 'IMDb' : service}{' '}
                <IconExternalLink size={12} style={{ verticalAlign: 'middle' }} />
              </Anchor>
            </>
          )}
        </Text>
      </Stack>
    </Group>
  )
}
