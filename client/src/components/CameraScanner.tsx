import { useEffect, useRef, useState } from 'react'
import { Alert, Box, Center, Loader, Text } from '@mantine/core'
import { IconCameraOff } from '@tabler/icons-react'
import { normalizeIsbn } from '../catalog/rules'
import classes from './CameraScanner.module.css'

type State = { kind: 'starting' } | { kind: 'running' } | { kind: 'error'; message: string; hint: string }

/**
 * Boundary object CameraScanner of the analysis model (NFR-21): reads the ISBN barcode of a book with the camera
 * of the device. Only valid ISBNs (EAN-13 starting with 978/979) are reported. The camera needs HTTPS (or
 * localhost) and the permission of the user.
 */
export function CameraScanner({ active, onIsbn }: { active: boolean; onIsbn: (isbn: string) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<State>({ kind: 'starting' })
  const report = useRef(onIsbn)
  useEffect(() => {
    report.current = onIsbn
  }, [onIsbn])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    let stop: (() => void) | undefined
    // Every start gets its own video element: a camera session that is stopped late (e.g. when the page is left
    // and opened again quickly) can then not take the picture away from the new one.
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.className = classes.video
    container.current?.prepend(video)
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState({
          kind: 'error',
          message: 'The camera cannot be used on this page.',
          hint: 'The camera needs a secure connection (https). Type the ISBN below or use a USB barcode scanner.',
        })
        return
      }
      try {
        // loaded only when needed, so that the rest of the app starts faster
        const [{ BrowserMultiFormatOneDReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import('@zxing/browser'),
          import('@zxing/library'),
        ])
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]])
        const reader = new BrowserMultiFormatOneDReader(hints)
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: 'environment' } },
          video,
          (result) => {
            const isbn = result ? normalizeIsbn(result.getText()) : null
            if (isbn && !cancelled) report.current(isbn)
          },
        )
        if (cancelled) controls.stop()
        else {
          stop = () => controls.stop()
          setState({ kind: 'running' })
        }
      } catch (e) {
        if (cancelled) return
        const name = e instanceof Error ? e.name : ''
        setState(
          name === 'NotAllowedError'
            ? {
                kind: 'error',
                message: 'Access to the camera was refused.',
                hint: 'Allow the camera for this site in the browser settings, or type the ISBN below.',
              }
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? { kind: 'error', message: 'No camera was found.', hint: 'Type the ISBN below or use a USB barcode scanner.' }
              : { kind: 'error', message: 'The camera could not be started.', hint: 'Close other apps that use the camera, or type the ISBN below.' },
        )
      }
    })()
    return () => {
      cancelled = true
      stop?.()
      video.remove()
    }
  }, [active])

  if (state.kind === 'error') {
    return (
      <Alert color="orange" variant="light" icon={<IconCameraOff size={18} />} data-testid="camera-error">
        <Text size="sm" fw={600}>
          {state.message}
        </Text>
        <Text size="sm">{state.hint}</Text>
      </Alert>
    )
  }
  return (
    <Box className={classes.frame} data-testid="camera" ref={container}>
      <div className={classes.window}>
        <div className={classes.line} />
      </div>
      {state.kind === 'starting' && active && (
        <Center className={classes.overlay}>
          <Loader color="white" />
        </Center>
      )}
      <Text className={classes.caption} size="sm">
        {active ? 'Hold the barcode of the book inside the frame' : 'Scanning paused'}
      </Text>
    </Box>
  )
}
