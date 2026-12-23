import {useState,useRef,useEffect} from 'react'
import {createSupportTicket} from '../services/api'
import {ticketPayload} from '../utils/customerSupport'

// Keep the frozen in-flight request in the signed-in parent workspace so navigating
// between modules doesn't regenerate its idempotency key.
export function useSupportTicket({onAuthFailure}){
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
    try{payload=frozen.current??ticketPayload(draft,crypto.randomUUID())}
    catch(e){setNotice({error:true,text:e.message});return}
    lock.current=true;frozen.current=payload;setPending(payload);setBusy(true);setNotice(null);setResult(null)
    try{
      const response=await createSupportTicket(payload)
      if(!mounted.current)return
      frozen.current=null;setPending(null);setResult(response)
      setNotice({error:false,text:response.status==='created'?'Support ticket created. No message was sent.':'This identical request was already recorded. No duplicate created.'})
    }catch(e){
      if(!mounted.current)return
      if(['auth_required','forbidden'].includes(e.kind))auth.current?.()
      setNotice({error:true,text:e.status===409?'The request conflicts with existing data or the order is unavailable. Check the ticket list.':'Ticket creation was not confirmed. Check the ticket list or retry the same request.'})
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  function discard(){
    if(lock.current)return
    frozen.current=null;setPending(null);setNotice(null)
  }
  return {pending,busy,notice,result,submit,discard}
}
