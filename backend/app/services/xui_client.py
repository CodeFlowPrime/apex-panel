import logging
import time
import httpx
from typing import List, Dict, Any, Optional

logger = logging.getLogger(__name__)

class XUIClient:
    # Class-level caching to prevent overloading 3x-ui API
    _clients_cache = None
    _clients_cache_time = 0.0
    _online_cache = None
    _online_cache_time = 0.0
    
    CACHE_TTL = 10.0  # seconds

    @classmethod
    def invalidate_cache(cls):
        cls._clients_cache = None
        cls._clients_cache_time = 0.0
        cls._online_cache = None
        cls._online_cache_time = 0.0

    def __init__(self, panel_url: str, api_token: str):
        self.panel_url = panel_url.rstrip("/")
        self.api_token = api_token
        self.headers = {
            "Authorization": f"Bearer {self.api_token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        # Create an async httpx client
        self.client = httpx.AsyncClient(
            base_url=self.panel_url,
            headers=self.headers,
            timeout=15.0,
            verify=False  # Disable SSL verification for self-signed certificates
        )

    async def close(self):
        await self.client.aclose()

    async def test_connection(self) -> bool:
        try:
            response = await self.client.get("/panel/api/server/status")
            if response.status_code == 200:
                data = response.json()
                return data.get("success", False)
            return False
        except Exception as e:
            logger.error(f"XUI connection test failed: {e}")
            return False

    async def get_inbounds(self) -> List[Dict[str, Any]]:
        try:
            response = await self.client.get("/panel/api/inbounds/list")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    return data.get("obj", [])
            return []
        except Exception as e:
            logger.error(f"Failed to fetch inbounds: {e}")
            return []

    async def get_clients(self) -> List[Dict[str, Any]]:
        now = time.time()
        if XUIClient._clients_cache is not None and (now - XUIClient._clients_cache_time) < XUIClient.CACHE_TTL:
            return XUIClient._clients_cache
        try:
            response = await self.client.get("/panel/api/clients/list")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    res = data.get("obj", [])
                    XUIClient._clients_cache = res
                    XUIClient._clients_cache_time = now
                    return res
            return []
        except Exception as e:
            logger.error(f"Failed to fetch clients: {e}")
            return []

    async def get_client(self, email: str) -> Optional[Dict[str, Any]]:
        try:
            response = await self.client.get(f"/panel/api/clients/get/{email}")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    obj = data.get("obj", {})
                    client_rec = obj.get("client", {})
                    if client_rec:
                        res = dict(client_rec)
                        res["inboundIds"] = obj.get("inboundIds", [])
                        res["usedTraffic"] = obj.get("usedTraffic", 0)
                        res["traffic"] = {
                            "up": obj.get("usedTraffic", 0),
                            "down": 0,
                            "total": client_rec.get("totalGB", 0) * 1024 * 1024 * 1024 if client_rec.get("totalGB") else 0
                        }
                        return res
            return None
        except Exception as e:
            logger.error(f"Failed to fetch client {email}: {e}")
            return None

    async def get_online_clients(self) -> List[str]:
        now = time.time()
        if XUIClient._online_cache is not None and (now - XUIClient._online_cache_time) < XUIClient.CACHE_TTL:
            return XUIClient._online_cache
        try:
            response = await self.client.post("/panel/api/clients/onlines")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    res = data.get("obj", [])
                    XUIClient._online_cache = res
                    XUIClient._online_cache_time = now
                    return res
            return []
        except Exception as e:
            logger.error(f"Failed to fetch online clients: {e}")
            return []

    async def get_last_online_times(self) -> Dict[str, int]:
        try:
            response = await self.client.post("/panel/api/clients/lastOnline")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    # Returns a dict of email -> timestamp
                    return data.get("obj", {})
            return {}
        except Exception as e:
            logger.error(f"Failed to fetch last online times: {e}")
            return {}

    async def add_client(self, inbound_ids: List[int], client_data: Dict[str, Any]) -> bool:
        try:
            payload = {
                "client": client_data,
                "inboundIds": inbound_ids
            }
            response = await self.client.post("/panel/api/clients/add", json=payload)
            if response.status_code == 200:
                data = response.json()
                success = data.get("success", False)
                if success:
                    XUIClient.invalidate_cache()
                return success
            logger.error(f"Add client API error: {response.status_code} - {response.text}")
            return False
        except Exception as e:
            logger.error(f"Failed to add client: {e}")
            return False

    async def update_client(self, email: str, client_data: Dict[str, Any], inbound_ids: Optional[List[int]] = None) -> bool:
        try:
            # Note: in 3x-ui update, it expects client details in the body, and inboundIds query params filter if supplied
            params = {}
            if inbound_ids:
                params["inboundIds"] = ",".join(map(str, inbound_ids))
            
            response = await self.client.post(
                f"/panel/api/clients/update/{email}", 
                json=client_data,
                params=params
            )
            if response.status_code == 200:
                data = response.json()
                success = data.get("success", False)
                if success:
                    XUIClient.invalidate_cache()
                return success
            logger.error(f"Update client API error: {response.status_code} - {response.text}")
            return False
        except Exception as e:
            logger.error(f"Failed to update client {email}: {e}")
            return False

    async def delete_client(self, email: str) -> bool:
        try:
            response = await self.client.post(f"/panel/api/clients/del/{email}")
            if response.status_code == 200:
                data = response.json()
                success = data.get("success", False)
                if success:
                    XUIClient.invalidate_cache()
                return success
            logger.error(f"Delete client API error: {response.status_code} - {response.text}")
            return False
        except Exception as e:
            logger.error(f"Failed to delete client {email}: {e}")
            return False

    async def reset_client_traffic(self, email: str) -> bool:
        try:
            response = await self.client.post(f"/panel/api/clients/resetTraffic/{email}")
            if response.status_code == 200:
                data = response.json()
                success = data.get("success", False)
                if success:
                    XUIClient.invalidate_cache()
                return success
            logger.error(f"Reset client traffic API error: {response.status_code} - {response.text}")
            return False
        except Exception as e:
            logger.error(f"Failed to reset traffic for client {email}: {e}")
            return False
            
    async def get_sub_links(self, sub_id: str) -> List[str]:
        try:
            response = await self.client.get(f"/panel/api/clients/subLinks/{sub_id}")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    return data.get("obj", [])
            return []
        except Exception as e:
            logger.error(f"Failed to fetch sub links for subId {sub_id}: {e}")
            return []
            
    async def get_client_links(self, email: str) -> List[str]:
        try:
            response = await self.client.get(f"/panel/api/clients/links/{email}")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    return data.get("obj", [])
            return []
        except Exception as e:
            logger.error(f"Failed to fetch client links for {email}: {e}")
            return []

    async def get_client_ips(self, email: str) -> List[str]:
        try:
            response = await self.client.post(f"/panel/api/clients/ips/{email}")
            if response.status_code == 200:
                data = response.json()
                if data.get("success", False):
                    # In 3x-ui, it might return a list of formatted IP strings or string
                    res_obj = data.get("obj", [])
                    if isinstance(res_obj, list):
                        return res_obj
                    elif isinstance(res_obj, str):
                        return [res_obj]
            return []
        except Exception as e:
            logger.error(f"Failed to fetch IPs for client {email}: {e}")
            return []

    async def clear_client_ips(self, email: str) -> bool:
        try:
            response = await self.client.post(f"/panel/api/clients/clearIps/{email}")
            if response.status_code == 200:
                data = response.json()
                return data.get("success", False)
            return False
        except Exception as e:
            logger.error(f"Failed to clear IPs for client {email}: {e}")
            return False
