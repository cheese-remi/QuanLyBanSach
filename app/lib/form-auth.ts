import {timingSafeEqual} from 'node:crypto'
export function authorizedForm(req:Request){
 const secret=process.env.FORM_SECRET?.trim()
 if(!secret)return false
 const supplied=Buffer.from((req.headers.get('authorization')||'').trim()),expected=Buffer.from('Bearer '+secret)
 return supplied.length===expected.length&&timingSafeEqual(supplied,expected)
}
