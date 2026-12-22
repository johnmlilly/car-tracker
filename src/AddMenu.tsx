import { ChevronDown, Gauge, Plus, Receipt, ScanLine, Wrench, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Vehicle } from '../shared/api'
import { Link } from './Link'

type AddKind = 'service' | 'odometer' | 'minder'

export interface AddMenuProps {
  vehicle: Pick<Vehicle, 'id' | 'name' | 'scheduleModel'>
  /** Opens the drawer for the chosen item; Receipt navigates instead. `opener` gets focus back after. */
  onChoose: (kind: AddKind, opener: HTMLElement | null) => void
}

interface AddItem {
  kind: 'receipt' | AddKind
  icon: LucideIcon
  title: string
  description: string
}

const ITEMS: AddItem[] = [
  { kind: 'receipt', icon: Receipt, title: 'Receipt', description: 'Take a photo or upload a file' },
  { kind: 'service', icon: Wrench, title: 'Service', description: 'Enter the details by hand' },
  { kind: 'odometer', icon: Gauge, title: 'Odometer', description: 'Log a mileage reading' },
  { kind: 'minder', icon: ScanLine, title: 'Minder code', description: 'Log a code shown by the car' },
]

function itemsFor(vehicle: AddMenuProps['vehicle']) {
  return ITEMS.filter((item) => item.kind !== 'minder' || vehicle.scheduleModel === 'minder')
}

const receiptHref = (vehicleId: number) => `/receipts/new?vehicle=${vehicleId}`

function ItemBody({ item: { icon: Icon, title, description } }: { item: AddItem }) {
  return (
    <>
      <span className="grid size-[42px] shrink-0 place-items-center rounded-md bg-brand-soft text-brand-text">
        <Icon className="size-5 text-brand-text" aria-hidden />
      </span>
      <span>
        <span className="block text-[15px] font-bold text-ink">{title}</span>
        <span className="block text-xs text-ink-3">{description}</span>
      </span>
    </>
  )
}

/** Add button with a dropdown, for screens 640px and wider. */
export function AddDropdown({ vehicle, onChoose, align = 'start' }: AddMenuProps & { align?: 'start' | 'end' }) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} type="button">
          <Plus aria-hidden />
          Add
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-64 p-1.5">
        {itemsFor(vehicle).map((item) => {
          const { kind } = item
          const className = 'gap-3.5 rounded-md px-2 py-2.5'
          return kind === 'receipt' ? (
            <DropdownMenuItem key={kind} asChild className={className}>
              <Link href={receiptHref(vehicle.id)}>
                <ItemBody item={item} />
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={kind} className={className} onSelect={() => onChoose(kind, trigger.current)}>
              <ItemBody item={item} />
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const ROW =
  'flex w-full items-center gap-3.5 rounded-md px-2 py-2.5 text-left hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'

/** Round Add button with a bottom sheet, for the phone bar. */
export function AddSheet({ vehicle, onChoose }: AddMenuProps) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger
        ref={trigger}
        aria-label="Add"
        className="mx-4 -mt-5 grid size-14 place-items-center rounded-full border-4 border-background bg-primary text-primary-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Plus className="size-[26px]" aria-hidden />
      </DrawerTrigger>
      <DrawerContent className="bg-surface data-[vaul-drawer-direction=bottom]:rounded-t-lg">
        <div className="overflow-y-auto px-3 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <DrawerTitle className="px-2 text-lg font-bold text-ink">Add</DrawerTitle>
          <DrawerDescription className="px-2 pb-2 text-xs text-ink-3">{vehicle.name}</DrawerDescription>
          <ul>
            {itemsFor(vehicle).map((item) => {
              const { kind } = item
              return (
                <li key={kind}>
                  {kind === 'receipt' ? (
                    <Link href={receiptHref(vehicle.id)} className={ROW}>
                      <ItemBody item={item} />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={ROW}
                      onClick={() => {
                        setOpen(false)
                        onChoose(kind, trigger.current)
                      }}
                    >
                      <ItemBody item={item} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
