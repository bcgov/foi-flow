from request_api.queue_export import ExportTooLarge, export_slot
from request_api.queue_column_filters import parse_queue_filters
from flask import g, request, jsonify
import flask
from flask_restx import Namespace, Resource
from flask_cors import cross_origin

from request_api.tracer import Tracer
from request_api.utils.util import  cors_preflight, allowedorigins, getrequiredmemberships
from request_api.utils.enums import MinistryTeamWithKeycloackGroup, UserGroup
from request_api.auth import AuthHelper, auth
from request_api.tracer import Tracer
from request_api.exceptions import BusinessException
from request_api.services.dashboardservice import dashboardservice

API = Namespace('FOI Flow Dashboard', description='Endpoints for Dashboard')
TRACER = Tracer.get_instance()

@cors_preflight('GET,OPTIONS')
@API.route('/dashboardpagination', defaults={'queuetype':None})
@API.route('/dashboardpagination/<queuetype>')
class DashboardPagination(Resource):
    """ Retrives the foi request based on the queue type.
    """
    @staticmethod
    @TRACER.trace()
    @cross_origin(origins=allowedorigins())
    @auth.require
    @cors_preflight('GET,POST,OPTIONS')
    @auth.ismemberofgroups(getrequiredmemberships())
    def get(queuetype = "all"):
        try:
            DEFAULT_PAGE = 1
            DEFAULT_SIZE = 10
            DEFAULT_SORT_ITEMS = ['currentState']
            DEFAULT_SORT_ORDERS = ['desc']
            DEFAULT_FILTER_FIELDS = [
                                        'idNumber',
                                        'axisRequestId',
                                        'currentState',
                                        'firstName',
                                        'lastName',
                                        'assignedToFirstName',
                                        'assignedToLastName',
                                        'assignedministrypersonFirstName',
                                        'assignedministrypersonLastName',
                                        'requestType',
                                        'proactiveDisclosureCategory'
                                    ]
            DEFAULT_ADDITIONAL_FILTER = 'All'
            _page = flask.request.args.get('page', DEFAULT_PAGE, type=int)
            _size = flask.request.args.get('size', DEFAULT_SIZE, type=int)
            _sortingitems = flask.request.args.getlist('sortingitems[]')
            _sortingorders = flask.request.args.getlist('sortingorders[]')
            _filterfields = flask.request.args.getlist('filters[]')
            _additionalfilter = flask.request.args.get('additionalfilter', DEFAULT_ADDITIONAL_FILTER, type=str)
            _userid = flask.request.args.get('userid', None, type=str)
            try:
                column_filters = parse_queue_filters(flask.request.args)
            except ValueError:
                return {"message": "Invalid request queue filters"}, 400
            if(len(_sortingitems) == 0):
                _sortingitems = DEFAULT_SORT_ITEMS
            if(len(_sortingorders) == 0):
                _sortingorders = DEFAULT_SORT_ORDERS
            if(len(_filterfields) == 0):
                _filterfields = DEFAULT_FILTER_FIELDS
            _keyword = flask.request.args.get('keyword', None, type=str)

            export = flask.request.args.get("queueExport") == "1"
            if export:
                _userid = AuthHelper.getuserid()
                if not _userid:
                    return {"message": "Missing account"}, 403
                if _additionalfilter not in ("All", "myRequests", "watchingRequests", "unassignedRequests"):
                    return {"message": "Invalid queue"}, 400
                if queuetype == "ministry" and _additionalfilter == "unassignedRequests":
                    return {"message": "Invalid Ministry queue"}, 400
                if not export_slot.acquire(blocking=False):
                    return {"message": "Export busy"}, 429
            try:
                groups = AuthHelper.getusergroups()
                requests = None
                statuscode = 200
                if (AuthHelper.getusertype() == "iao") and (queuetype is None or queuetype == "all"):
                    requests = dashboardservice().getrequestqueuepagination(groups, _page, _size, _sortingitems, _sortingorders, _filterfields, _keyword, _additionalfilter, _userid, column_filters=column_filters, export=export)
                elif  queuetype is not None and queuetype == "ministry" and AuthHelper.getusertype() == "ministry":
                    requests = dashboardservice().getministryrequestqueuepagination(AuthHelper.getministrygroups(), _page, _size, _sortingitems, _sortingorders, _filterfields, _keyword, _additionalfilter, _userid, column_filters=column_filters, export=export)
                else:
                    statuscode = 401

                if export and statuscode == 200:
                    requests.headers["Cache-Control"] = "private, no-store"
                return requests, statuscode
            except ExportTooLarge:
                return {"message": "Narrow the queue filters before exporting"}, 413
            finally:
                if export:
                    export_slot.release()
        except BusinessException as exception:
            return {'status': exception.status_code, 'message':exception.message}, 500
