// Optimize two nonadjacent interactions simultaneously. An itinerary can be
// unreachable after either single edit although the pair is strictly legal.
#define QIYUE_FOCUS_LIBRARY
#include "focus.cpp"

namespace paired {
using namespace focused;
struct Deal { Order first,second; bool anywhere=false; };

vector<int> positions(const Order& rest,const Order& block,bool full) {
    vector<int> result;
    int place=gc[block.front()];
    for(int i=0;i<int(rest.size());i++) {
        bool near=false;
        for(int k=max(0,i-1);k<=i;k++) {
            int id=rest[k];
            if(id<0)near|=min(manh(place,216),manh(place,6))<=3;
            else near|=manh(place,gc[id])<=4;
        }
        if(full||near)result.push_back(i);
    }
    return result;
}
void pairScan(const Order& base,const Deal& d) {
    Order rest=base;
    for(int id:d.first)removeId(rest,id);
    for(int id:d.second)removeId(rest,id);
    auto a=positions(rest,d.first,d.anywhere);
    auto b=positions(rest,d.second,d.anywhere);
    for(int i:a)for(int j:b){
        Order p=rest;
        int high=max(i,j),low=min(i,j);
        auto& first=i<=j?d.first:d.second;
        auto& second=i<=j?d.second:d.first;
        p.insert(p.begin()+high,second.begin(),second.end());
        p.insert(p.begin()+low,first.begin(),first.end());
        proposals++;
        evaluatePlan(p);
    }
}

void economyScan(const Order& base) {
    Order shoes,doors;
    for(int id:base)if(id>=0) {
        int t=gtype[id];
        if(t==12)shoes.push_back(id);
        if(t>=4&&t<=6)doors.push_back(id);
    }
    for(int gate=0;gate<1<<int(doors.size());gate++){
        if(__builtin_popcount(unsigned(gate))>2)continue;
        Order root=base;
        for(int j=0;j<int(doors.size());j++)if(gate>>j&1)removeId(root,doors[j]);
        for(int mask=0;mask<1<<int(shoes.size());mask++) {
            if(__builtin_popcount(unsigned(mask))>6)continue;
            Order plan=root;
            for(int j=0;j<int(shoes.size());j++)if(mask>>j&1)removeId(plan,shoes[j]);
            proposals++;evaluatePlan(plan);
        }
    }
}

int run(int argc,char** argv) {
    if(argc!=4)throw runtime_error("paired.exe ledger variant new_output_dir");
    init();loadbase();output=argv[3];
    if(!filesystem::create_directory(output))throw runtime_error("new output required");
    int variant=stoi(argv[2]);
    auto original=compress(argv[1]);
    evaluatePlan(original);if(record<=-INF)throw runtime_error("failed to reconstruct reference");
    auto start=Clock::now();
    vector<Deal> deals={
        {{54},{81},true},{{104},{21}},{{64},{21}},{{20},{21}},
        {{54},{104}},{{81},{104}},{{54},{9}},{{81},{9}},
        {{38},{54}},{{54},{36}},{{81},{36}},{{81},{86}},
        {{78},{319}},{{137},{78}},{{137},{186}},
        {{86},{198}},{{86},{71}},{{198},{213}},{{198},{199}},
        {{218},{199}},{{218},{78}},{{218},{93}},{{218},{1}},{{218},{186}},
        {{15},{1}},{{15},{256}},{{108},{107}},{{108},{124}},{{108},{440}},
        {{15},{78}},{{15},{159}},{{1},{199}},{{1},{159}},{{1},{84,309}},
        {{108},{31,256}},{{218},{94,319}},{{218},{196,421}},
        {{42},{54}},{{42},{104}},{{42},{20}},{{42},{21}},{{42},{71}},
        {{59},{44}},{{43},{42}},{{29},{42}},{{162},{44}},
        {{159},{147,162}},{{229},{128}},{{319},{128}},{{229},{93}},
        {{54},{164,149,134}},{{104},{22,21}},{{134},{22,21}},
        {{134},{89}},{{134},{149}},{{223,224},{177,132}},
        {{9},{22,21}},{{20},{52}},{{64},{52}},{{114},{143}},
        {{143},{126}},{{82},{83}},{{61},{93}},{{107},{93}},
    };
    if(variant)reverse(deals.begin(),deals.end());
    for(int pass=0;pass<3;pass++) {
        int old=record;
        const Order reference=incumbent;
        economyScan(reference);
        for(const auto& deal:deals){
            Order base=incumbent;
            pairScan(base,deal);
        }
        if(old==record)break;
    }
    publishStatus("finished",int(chrono::duration_cast<chrono::seconds>(Clock::now()-start).count()));
    return 0;
}
}
int main(int argc,char** argv){
    try{return paired::run(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
