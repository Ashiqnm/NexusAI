import {useState,useRef,useEffect} from 'react'
import {changeTicketStatus} from '../services/api'
import {transitionPayload} from '../utils/ticketLifecycle'

// Keep the frozen in-flight request in the signed-in parent workspace so navigating
// between modules doesn't regenerate its idempotency key.
export function useTicketLifecycle({onAuthFailure}){
  const [pending,setPending]=useState(null)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState(null)
  const [result,setResult]=useState(null)
  const lock=useRef(false),frozen=useRef(null),mounted=useRef(false),auth=useRef(onAuthFailure)
  useEffect(()=>{auth.current=onAuthFailure},[onAuthFailure])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  async function submit(draft){
    if(lock.current)return
    let payload
    try{payload=frozen.current??transitionPayload(draft,crypto.randomUUID())}
    catch(e){setNotice({error:true,text:e.message});return}
    lock.current=true;frozen.current=payload;setPending(payload);setBusy(true);setNotice(null);setResult(null)
    try{
      const response=await changeTicketStatus(payload)
      if(!mounted.current)return
      frozen.current=null;setPending(null);setResult(response)
      setNotice({error:false,text:response.status==='changed'?'Ticket status updated. No message was sent.':'This identical status change was already recorded.'})
    }catch(e){
      if(!mounted.current)return
      if(['auth_required','forbidden'].includes(e.kind))auth.current?.()
      setNotice({error:true,text:e.status===409?'Ticket state changed or the request conflicts. Reload the history before choosing a new action.':'Status change not confirmed. Reload history or retry the same request.'})
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  function discard(){
    if(lock.current)return
    frozen.current=null;setPending(null);setNotice(null)
  }
  return {pending,busy,notice,result,submit,discard}
}
