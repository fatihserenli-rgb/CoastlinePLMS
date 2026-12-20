import { useState } from 'react'
import { Badge, Button, Card, Center, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { IconListDetails, IconPlus } from '@tabler/icons-react'
import { Link, useNavigate } from 'react-router'
import { LIST_SORT_LABEL } from '../../lists/types'
import { useLists } from '../../lists/useLists'
import { usePendingIds } from '../../sync/useSync'
import { ListFormDialog } from './ListDialogs'

/** The Lists view (NFR-3, CustomListView of UC-14): the custom lists of the library and "New list" (FR-55). */
export function ListsPage() {
  const lists = useLists()
  const pending = usePendingIds()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Title order={2} visibleFrom="sm">
            Lists
          </Title>
          {lists && (
            <Text c="dimmed" size="sm" data-testid="list-count">
              {lists.length} list{lists.length === 1 ? '' : 's'}
            </Text>
          )}
        </div>
        <Button leftSection={<IconPlus size={18} />} onClick={() => setCreating(true)}>
          New list
        </Button>
      </Group>

      {!lists ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : lists.length === 0 ? (
        <Card withBorder padding="xl" data-testid="no-lists">
          <Stack align="center" gap="xs">
            <IconListDetails size={32} />
            <Text fw={600}>No lists yet</Text>
            <Text size="sm" c="dimmed" ta="center">
              Group books and DVDs in your own lists, e.g. “To read” or “Sci-Fi Weekend”. An item can be in several
              lists.
            </Text>
          </Stack>
        </Card>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          {lists.map((l) => (
            <Card key={l.id} withBorder padding="lg" component={Link} to={`/lists/${l.id}`} data-testid="list-card">
              <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text fw={600} truncate>
                  {l.name}
                </Text>
                <Badge variant="light" color="navy">
                  {l.entries.length}
                </Badge>
              </Group>
              {l.description && (
                <Text size="sm" c="dimmed" lineClamp={2}>
                  {l.description}
                </Text>
              )}
              <Group gap="xs" mt="xs">
                <Text size="xs" c="dimmed">
                  sorted by {LIST_SORT_LABEL[l.sortOrder].toLowerCase()}
                </Text>
                {pending.has(l.id) && (
                  <Badge size="xs" variant="light" color="orange">
                    Not synchronised
                  </Badge>
                )}
              </Group>
            </Card>
          ))}
        </SimpleGrid>
      )}
      <ListFormDialog
        opened={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => navigate(`/lists/${id}`)}
      />
    </Stack>
  )
}
