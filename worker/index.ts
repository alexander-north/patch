import { Hono } from 'hono'
import api,{type Bindings} from './api'
const app = new Hono<{Bindings:Bindings}>()
app.route('/',api)
app.get('/api/health',c=>c.json({ok:true,app:'Patch'}))
app.onError((_e,c)=>c.json({error:'Service unavailable.'},503))
export default app
