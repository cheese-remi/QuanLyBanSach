import type {Metadata} from 'next'
import './style.css'
export const metadata:Metadata={
 title:'Vận hành đơn sách — Bảo Ngọc & Team',
 description:'Quản lý đơn hàng, kho, vận chuyển và đối soát sách.',
}
export default function Layout({children}:{children:React.ReactNode}){return <html lang="vi"><body>{children}</body></html>}
