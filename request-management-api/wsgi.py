import threading
import eventlet

# Python 3.13 binds threading._active_limbo_lock as a default argument of
# _DeleteDummyThreadOnDel.__del__, where eventlet cannot green it. Detach it
# before patching and rebind it to the greened lock afterwards.
_dummy_thread_del = getattr(getattr(threading, "_DeleteDummyThreadOnDel", None), "__del__", None)
if _dummy_thread_del is not None and _dummy_thread_del.__defaults__:
    _dummy_thread_del.__defaults__ = (None,) + _dummy_thread_del.__defaults__[1:]

#Monkey patch to allow for async actions (aka multiple workers)
eventlet.monkey_patch()

if _dummy_thread_del is not None and _dummy_thread_del.__defaults__:
    _dummy_thread_del.__defaults__ = (threading._active_limbo_lock,) + _dummy_thread_del.__defaults__[1:]


import os
from request_api import create_app, socketio
from flask_socketio import ConnectionRefusedError
from flask_socketio import emit
from request_api.auth import AuthHelper
from flask import g, request
from request_api.auth import AuthHelper
from request_api.exceptions import BusinessException
from flask import current_app
from request_api.utils.redissubscriber import RedisSubscriberService
from request_api.services.publication_events.completed_stream_consumer import PublicationCompletedStreamConsumer
from request_api.services.publication_events.scheduler import PublicationPrePublishingScheduler
from request_api.services.external.n8nworkflowoutboxdispatcher import N8NWorkflowOutboxDispatcher, dispatcherenabled
from request_api.services.workflowengine import isn8n
import logging

@socketio.on('connect')
def connect(message):
    if not isinstance(message, dict):
        raise ConnectionRefusedError('unauthorized!')
    userid = __getauthenticateduserid(message)
    if userid is not None:
        current_app.logger.info('socket connection established for user: ' + userid + ' | sid: ' + request.sid)
    else:
        disconnect()
        raise ConnectionRefusedError('unauthorized!')

 
@socketio.on('disconnect')
def disconnect(reason=None):
    current_app.logger.info('socket disconnected for sid: '+request.sid)
    

def __getauthenticateduserid(message):    
    if message.get("userid") is not None and __isvalidnonce(message) == True: 
        return message.get("userid")
    else:
        return __validatejwt(message)   
      

def __isvalidnonce(message):
    if message.get("rkey") is not None and message.get("rkey") == os.getenv("SOCKETIO_CONNECT_NONCE"):
        return True
    return False

def __validatejwt(message):
    if "x-jwt-token" in message and message.get("x-jwt-token") is not None:
        try:
            return AuthHelper.getwsuserid(message.get("x-jwt-token"))            
        except BusinessException as exception:
            current_app.logger.warning("Websocket JWT validation failed: %s", exception)
        except Exception:
            current_app.logger.exception("Unexpected websocket JWT validation error")
    return None 

@socketio.on_error()
def error_handler(e):
    current_app.logger.error("Socket error: %s", e, exc_info=(type(e), e, e.__traceback__))

APP = create_app()
if __name__ == "__main__":
    port = int(os.environ.get('PORT', 5000))

    messagequeue = os.getenv('SOCKETIO_MESSAGE_QUEUE', 'INMEMORY')

    socketio.init_app(
        APP,
        async_mode='eventlet',
        path='/api/v1/socket.io'
    )

    if os.getenv("SOCKETIO_MESSAGE_QTYPE") == "REDIS":
        subscriber = RedisSubscriberService(socketio)
        subscriber.start()

    if os.getenv("PUBLICATION_COMPLETED_CONSUMER_ENABLED", "true").lower() == "true":
        try:
            publication_completed_consumer = PublicationCompletedStreamConsumer.from_env(app=APP)
            publication_completed_consumer.start()
        except Exception as exception:
            logging.error("Unable to start publication completed stream consumer: %s", exception)

    if os.getenv("PUBLICATION_PREPUBLISHING_SCHEDULER_ENABLED", "true").lower() == "true":
        try:
            publication_prepublishing_scheduler = PublicationPrePublishingScheduler.from_env(app=APP)
            publication_prepublishing_scheduler.start()
        except Exception as exception:
            logging.error("Unable to start publication pre-publishing scheduler: %s", exception)

    if isn8n() and dispatcherenabled():
        try:
            n8n_outbox_dispatcher = N8NWorkflowOutboxDispatcher.from_env(app=APP)
            n8n_outbox_dispatcher.start()
        except Exception as exception:
            logging.exception("Unable to start n8n workflow outbox dispatcher: %s", exception)

    socketio.run(
        APP,
        port=port,
        host='0.0.0.0',
        log_output=False,
        use_reloader=False
    )
    


    
    
